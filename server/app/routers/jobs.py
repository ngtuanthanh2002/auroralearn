from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from pydantic import ValidationError
from sqlmodel import Session, select

from app.auth import get_current_user, require_admin
from app.db import get_session
from app.models import Job, User, new_id
from app.services import billing, omr
from app.services.audio_probe import AudioProbeError
from app.services.importer import ScoreImportError
from app.services.jobs import complete_job_with_song, job_to_dict
from app.services.songs import require_rights
from app.services.storage import FileTooLarge

router = APIRouter(tags=["jobs"])

AUDIO_EXTS = {".mp3", ".wav", ".flac", ".ogg", ".m4a"}


@router.post("/songs/analyze", status_code=status.HTTP_202_ACCEPTED)
def analyze_audio(
    request: Request,
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    artist: Optional[str] = Form(None),
    rightsConfirmed: bool = Form(False),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    state = request.app.state
    settings = state.settings
    filename = file.filename or ""
    ext = Path(filename).suffix.lower()
    if ext not in AUDIO_EXTS:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Chỉ hỗ trợ mp3, wav, flac, ogg, m4a")
    rights_at = require_rights(rightsConfirmed)
    # Kiểm tra hạn mức TRƯỚC khi nhận file: không tải lên rồi mới báo hết lượt.
    billing.enforce_audio_quota(session, user, settings)

    job_id = new_id()
    key = f"jobs/{job_id}/input{ext}"
    try:
        state.storage.save_stream(key, file.file, int(settings.max_audio_upload_mb * 1024 * 1024))
    except FileTooLarge as e:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"File vượt quá {settings.max_audio_upload_mb} MB") from e
    try:
        duration = state.probe_duration(state.storage.local_path(key))
    except AudioProbeError as e:
        state.storage.delete(f"jobs/{job_id}")
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
    if duration > settings.max_audio_duration_sec:
        state.storage.delete(f"jobs/{job_id}")
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Audio dài {duration:.1f} giây, vượt giới hạn {settings.max_audio_duration_sec:g} giây",
        )

    # Kiểm lại dưới khóa: lần kiểm ở đầu chỉ để báo sớm, request song song có thể đã dùng hết lượt trong lúc tải file.
    try:
        billing.quota_lock(session, f"user:{user.id}")
        period_id, org_id = billing.charge_upload(session, user, settings)
    except HTTPException:
        state.storage.delete(f"jobs/{job_id}")
        raise
    dispatcher = state.dispatcher
    job = Job(
        id=job_id,
        owner_id=user.id,
        title=(title or "").strip() or Path(filename).stem or "Bài không tên",
        artist=(artist or "").strip() or None,
        input_key=key,
        input_ext=ext.lstrip("."),
        input_duration_sec=round(duration, 3),
        rights_confirmed_at=rights_at,
        dispatcher=dispatcher.name,
        message=dispatcher.initial_message(),
        period_id=period_id,
        org_id=org_id,
    )
    session.add(job)
    session.commit()
    session.refresh(job)
    state.worker.notify()
    return job_to_dict(job)


@router.post("/songs/omr", status_code=status.HTTP_202_ACCEPTED)
def analyze_sheet_images(
    request: Request,
    files: list[UploadFile] = File(..., description="Ảnh các trang sheet, theo thứ tự trang"),
    title: Optional[str] = Form(None),
    artist: Optional[str] = Form(None),
    rightsConfirmed: bool = Form(False),
    keyFifths: int = Form(0, ge=-7, le=7),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    """Đọc ảnh sheet thành bài hát. Chạy trên Kaggle như phân tích âm thanh nên dùng chung hạn mức lượt phân tích.

    `keyFifths`: số dấu hóa ở bộ khóa người dùng nhìn thấy trên bản nhạc (dương = thăng, âm = giáng). Cần khai vì
    oemer hay bỏ sót bộ khóa (đo trên sheet của khách 2026-09-20: bản Rê trưởng ra 0 dấu thăng).
    """
    state = request.app.state
    settings = state.settings
    if not files:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Chưa có ảnh nào")
    if len(files) > settings.max_omr_pages:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Tối đa {settings.max_omr_pages} trang mỗi lần")
    rights_at = require_rights(rightsConfirmed)
    billing.enforce_audio_quota(session, user, settings)
    billing.enforce_song_quota(session, user, settings)

    max_bytes = int(settings.max_omr_image_mb * 1024 * 1024)
    pages: list[bytes] = []
    for i, f in enumerate(files, start=1):
        data = f.file.read(max_bytes + 1)
        if len(data) > max_bytes:
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"Trang {i} vượt quá {settings.max_omr_image_mb:g} MB")
        # Kiểm tra theo chữ ký đầu file, không tin phần mở rộng hay content-type trình duyệt gửi
        if omr.image_ext(data) is None:
            raise HTTPException(
                status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"Trang {i} ({f.filename or 'ảnh dán'}) không phải ảnh PNG, JPEG hoặc WebP"
            )
        pages.append(data)

    # Kiểm lại dưới khóa ngay trước khi ghi (xem `billing.quota_lock`).
    billing.quota_lock(session, f"user:{user.id}")
    period_id, org_id = billing.charge_upload(session, user, settings)
    billing.enforce_song_quota(session, user, settings)
    job_id = new_id()
    key = f"jobs/{job_id}/input.zip"
    state.storage.save_bytes(key, omr.build_input_zip(pages))
    first_name = Path(files[0].filename or "").stem
    dispatcher = state.dispatcher
    job = Job(
        id=job_id,
        owner_id=user.id,
        kind="omr",
        title=(title or "").strip() or (first_name if first_name and first_name.lower() not in ("image", "blob") else "") or "Bài từ ảnh sheet",
        artist=(artist or "").strip() or None,
        input_key=key,
        input_ext="zip",
        dispatcher=dispatcher.name,
        message=dispatcher.initial_message(),
        timings={"pages": len(pages), "keyFifths": keyFifths},
        rights_confirmed_at=rights_at,
        period_id=period_id,
        org_id=org_id,
    )
    session.add(job)
    session.commit()
    session.refresh(job)
    state.worker.notify()
    return job_to_dict(job)


def _get_job(session: Session, job_id: str, user: User) -> Job:
    job = session.get(Job, job_id)
    if job is None or (job.owner_id != user.id and not user.is_admin):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy job")
    return job


@router.get("/jobs")
def list_jobs(
    request: Request,
    all: bool = False,
    limit: Optional[int] = Query(None, ge=1),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> list[dict]:
    settings = request.app.state.settings
    limit = min(limit or settings.list_default_limit, settings.list_max_limit)
    stmt = select(Job)
    if not (all and user.is_admin):
        stmt = stmt.where(Job.owner_id == user.id)
    jobs = session.exec(stmt.order_by(Job.created_at.desc()).offset(offset).limit(limit)).all()  # type: ignore[attr-defined]
    return [job_to_dict(j) for j in jobs]


@router.get("/jobs/{job_id}")
def get_job(job_id: str, session: Session = Depends(get_session), user: User = Depends(get_current_user)) -> dict:
    return job_to_dict(_get_job(session, job_id, user))


@router.post("/jobs/{job_id}/result")
def upload_job_result(
    job_id: str,
    request: Request,
    song: Optional[UploadFile] = File(None, description="song.json (job âm thanh)"),
    midi: Optional[UploadFile] = File(None, description="song.mid"),
    musicxml: Optional[UploadFile] = File(None, description="song.musicxml (job ảnh sheet: bắt buộc, dựng bài từ file này)"),
    analysisLog: Optional[UploadFile] = File(None, description="analysis_log.json"),
    session: Session = Depends(get_session),
    admin: User = Depends(require_admin),
) -> dict:
    """Hoàn tất job thủ công (ManualDispatcher): admin tự chạy notebook trên Kaggle rồi upload output."""
    job = _get_job(session, job_id, admin)
    if job.status not in ("queued", "failed"):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Job đang ở trạng thái {job.status}, không thể upload kết quả")
    max_bytes = int(request.app.state.settings.max_score_upload_mb * 1024 * 1024)

    def read(upload: Optional[UploadFile]) -> Optional[bytes]:
        if upload is None:
            return None
        data = upload.file.read(max_bytes + 1)
        if len(data) > max_bytes:
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"{upload.filename} quá lớn")
        return data

    song_bytes = read(song)
    xml_bytes = read(musicxml)
    if job.kind == "omr":
        if not xml_bytes:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Job ảnh sheet cần file song.musicxml")
        try:
            song_bytes, xml_bytes = omr.song_json_from_pages(
                [xml_bytes], title=job.title, artist=job.artist, key_fifths=int((job.timings or {}).get("keyFifths") or 0)
            )
        except ScoreImportError as e:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
    elif not song_bytes:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Thiếu file song.json")
    try:
        record = complete_job_with_song(
            session,
            request.app.state.storage,
            job,
            song_bytes,
            midi=read(midi),
            musicxml=xml_bytes,
            analysis_log=read(analysisLog),
            extra_timings={"manualUpload": True},
            delete_input=request.app.state.settings.delete_job_input_on_success,
        )
    except ValidationError as e:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            {"message": "song.json không đúng schema", "errors": e.errors(include_url=False, include_context=False)},
        ) from e
    session.refresh(job)
    return {**job_to_dict(job), "songId": record.id}

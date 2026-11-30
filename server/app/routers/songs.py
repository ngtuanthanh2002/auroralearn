from pathlib import Path
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, delete, select

from app.auth import get_current_user, get_current_user_optional
from app.db import get_session
from app.models import (
    Assignment,
    AssignmentResult,
    PracticeSession,
    CopyrightReport,
    SongRecord,
    SongVersion,
    User,
    new_id,
    utcnow,
)
from app.services import analyzer_bridge, billing, rate_limit
from app.services.game import GAME_SONG_ID
from app.services.exporter import ExportError, song_to_midi_bytes, song_to_musicxml_bytes, song_to_piano_sheet_bytes
from app.services.importer import MIDI_EXTS, MUSICXML_EXTS, ScoreImportError, parse_score_file
from app.services.rate_limit import client_ip
from app.services.omr import image_ext
from app.services.songs import (
    apply_song,
    cover_url,
    check_imported_size,
    check_song_size,
    content_changed_by_owner,
    delete_song_record,
    ensure_preview,
    get_readable,
    get_writable,
    new_record,
    require_rights,
    set_visibility,
    song_summary,
    WITHOUT_DATA,
)
from app.song_schema import Song
from pydantic import BaseModel, Field as PydField, field_validator

from app.schemas import _EMAIL_RE

router = APIRouter(prefix="/songs", tags=["songs"])


@router.get("")
def list_songs(
    request: Request,
    response: Response,
    mine: bool = False,
    limit: Optional[int] = Query(None, ge=1),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
) -> list[dict]:
    settings = request.app.state.settings
    limit = min(limit or settings.list_default_limit, settings.list_max_limit)
    # Bài của mini game chỉ là khóa ngoại cho bảng điểm, không phải bài trong thư viện (admin thấy mọi bài riêng tư nên phải loại).
    stmt = select(SongRecord).options(WITHOUT_DATA).where(SongRecord.id != GAME_SONG_ID)
    if mine:
        if user is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Cần đăng nhập")
        stmt = stmt.where(SongRecord.owner_id == user.id)
    elif user is None:
        stmt = stmt.where(SongRecord.is_public == True)  # noqa: E712
    elif not user.is_admin:
        stmt = stmt.where(or_(SongRecord.is_public == True, SongRecord.owner_id == user.id))  # noqa: E712
    records = session.exec(stmt.order_by(SongRecord.updated_at.desc()).offset(offset).limit(limit)).all()  # type: ignore[attr-defined]
    # Tổng số bài (theo đúng bộ lọc) cho phân trang ở thư viện. Trả qua header để thân phản hồi vẫn là danh sách như
    # cũ (trang lớp học cũng gọi endpoint này). Trang đầu ít hơn `limit` thì đã biết tổng, khỏi đếm.
    if offset == 0 and len(records) < limit:
        total = len(records)
    else:
        total = int(session.exec(select(func.count()).select_from(stmt.order_by(None).subquery())).one())
    response.headers["X-Total-Count"] = str(total)
    owner_ids = {r.owner_id for r in records}
    owners = {u.id: u for u in session.exec(select(User).where(User.id.in_(owner_ids))).all()} if owner_ids else {}  # type: ignore[union-attr]
    for r in records:
        ensure_preview(session, r)
    # Điểm cao nhất + số buổi tập của người xem với từng bài (một câu GROUP BY, không truy vấn theo từng dòng):
    # thư viện hiện số sao đã đạt (khách yêu cầu 2026-10-22).
    best: dict[str, dict] = {}
    if user is not None and records:
        ids = [r.id for r in records]
        rows = session.exec(
            select(PracticeSession.song_id, func.max(PracticeSession.overall), func.count(PracticeSession.id))
            .where(PracticeSession.user_id == user.id, PracticeSession.song_id.in_(ids))  # type: ignore[union-attr]
            .group_by(PracticeSession.song_id)
        ).all()
        best = {sid: {"overall": float(mx), "sessions": int(n)} for sid, mx, n in rows}
    # Bài Pay-per-song đã hết kỳ của chính người xem: thư viện hiện khóa (một truy vấn kỳ + một lần tính quyền).
    locked: set[str] = set()
    if user is not None and not user.is_admin:
        candidates = [r for r in records if r.owner_id == user.id and r.pack_period_id is not None and not r.is_public]
        expired = billing.expired_pack_ids(session, {r.pack_period_id for r in candidates})  # type: ignore[misc]
        if expired and not billing.resolve_entitlement(session, user, settings).full_access:
            locked = {r.id for r in candidates if r.pack_period_id in expired}
    out = []
    for r in records:
        item = song_summary(r, owners.get(r.owner_id), user, best.get(r.id))
        item["locked"] = r.id in locked
        out.append(item)
    return out


def _ensure_unlocked(session: Session, record: SongRecord, user: Optional[User], settings) -> None:
    """Bài Pay-per-song hết kỳ: khóa luyện tập, mở bản nhạc, tải file (bài vẫn còn trong thư viện, xóa được)."""
    if user is not None and user.is_admin:
        return
    if billing.song_locked(session, record, settings):
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, billing.LOCKED_MESSAGE)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_song(
    song: Song,
    request: Request,
    isPublic: bool = False,
    rightsConfirmed: bool = False,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    """Tạo bài từ Song JSON (file bài xuất từ trình chỉnh sửa). Luôn cấp id mới.

    `isPublic=true` của người dùng thường chỉ là ĐỀ NGHỊ công khai, chờ admin duyệt.
    """
    settings = request.app.state.settings
    check_song_size(song, settings)
    rights_at = require_rights(rightsConfirmed)
    billing.quota_lock(session, f"user:{user.id}")  # xem billing.quota_lock
    billing.enforce_song_quota(session, user, settings)
    song = song.model_copy(update={"id": new_id()})
    record = new_record(song, user.id)
    record.rights_confirmed_at = rights_at
    set_visibility(record, user, isPublic)
    session.add(record)
    session.commit()
    return record.data


@router.post("/import", status_code=status.HTTP_201_CREATED)
def import_song(
    request: Request,
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    artist: Optional[str] = Form(None),
    isPublic: bool = Form(False),
    rightsConfirmed: bool = Form(False),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    rights_at = require_rights(rightsConfirmed)
    billing.enforce_song_quota(session, user, request.app.state.settings)
    filename = file.filename or ""
    ext = Path(filename).suffix.lower()
    if ext not in MIDI_EXTS | MUSICXML_EXTS:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Chỉ hỗ trợ .mid, .midi, .musicxml, .xml, .mxl")
    max_bytes = int(request.app.state.settings.max_score_upload_mb * 1024 * 1024)
    data = file.file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "File quá lớn")
    try:
        imported = parse_score_file(data, filename)
    except ScoreImportError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
    check_imported_size(imported, request.app.state.settings)

    song_title = (title or "").strip() or imported.title or Path(filename).stem or "Bài không tên"
    song_artist = (artist or "").strip() or imported.artist
    source = "midi" if ext in MIDI_EXTS else "musicxml"
    try:
        song = analyzer_bridge.build_song(
            imported, song_id=new_id(), title=song_title, source=source, artist=song_artist
        )
    except analyzer_bridge.AnalyzerUnavailable as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from e
    # Kiểm lại dưới khóa: dựng bài mất vài giây, request song song có thể đã chạm giới hạn trong lúc đó.
    billing.quota_lock(session, f"user:{user.id}")
    billing.enforce_song_quota(session, user, request.app.state.settings)
    record = new_record(song, user.id)
    record.rights_confirmed_at = rights_at
    set_visibility(record, user, isPublic)
    session.add(record)
    session.commit()
    return record.data


@router.post("/rearrange")
def rearrange_song(
    song: Song,
    request: Request,
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
) -> dict:
    """Tạo lại bản phối từ bài đang sửa trong editor. Không lưu gì: client xem kết quả rồi mới bấm Lưu.

    Không bắt đăng nhập vì bài mẫu (không nằm trên server) cũng mở được editor, nhưng chạy cả pipeline phối
    của analyzer nên khách vãng lai bị giới hạn theo IP và mọi bài đều bị chặn theo số nốt.
    """
    settings = request.app.state.settings
    check_song_size(song, settings)
    if user is None:
        ip = client_ip(request)
        retry = rate_limit.ip_blocked(
            session,
            "rearrange",
            ip,
            max_count=settings.rearrange_max_per_ip,
            window_minutes=settings.rearrange_window_minutes,
        )
        if retry is not None:
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                "Bạn tạo lại bản phối quá nhiều lần, thử lại sau hoặc đăng nhập.",
                headers={"Retry-After": str(retry)},
            )
        rate_limit.record(session, "rearrange", "", ip, success=True)
    try:
        result = analyzer_bridge.rearrange_song(song)
    except analyzer_bridge.AnalyzerUnavailable as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from e
    except ValueError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
    return result.model_dump(mode="json")


@router.get("/{song_id}")
def get_song(
    song_id: str,
    request: Request,
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
) -> dict:
    record = get_readable(session, song_id, user)
    _ensure_unlocked(session, record, user, request.app.state.settings)
    return record.data


@router.get("/{song_id}/info")
def get_song_info(
    song_id: str,
    request: Request,
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
) -> dict:
    """Thông tin quản lý của bài (công khai hay riêng tư, có sửa được không) - Song JSON không chứa các trường này."""
    record = get_readable(session, song_id, user, with_data=False)
    owner = session.get(User, record.owner_id)
    out = song_summary(record, owner, user)
    out["locked"] = not (user is not None and user.is_admin) and billing.song_locked(
        session, record, request.app.state.settings
    )
    return out


@router.put("/{song_id}")
def update_song(
    song_id: str,
    song: Song,
    request: Request,
    isPublic: Optional[bool] = Query(None),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    record = get_writable(session, song_id, user)
    check_song_size(song, request.app.state.settings)
    # Số phiên bản = max hiện có + 1 (không nạp toàn bộ blob). Hai request PUT song song vẫn có thể trùng số
    # -> bắt IntegrityError và thử lại một lần thay vì trả 500.
    last = session.exec(select(func.max(SongVersion.version)).where(SongVersion.song_id == song_id)).one()
    session.add(SongVersion(song_id=song_id, version=(last or 0) + 1, data=dict(record.data), created_by=user.id))
    try:
        session.flush()
    except IntegrityError:
        session.rollback()
        record = get_writable(session, song_id, user)
        last = session.exec(select(func.max(SongVersion.version)).where(SongVersion.song_id == song_id)).one()
        session.add(SongVersion(song_id=song_id, version=(last or 0) + 1, data=dict(record.data), created_by=user.id))
    update: dict = {"id": song_id}
    if song.analysis is not None:
        update["analysis"] = song.analysis.model_copy(update={"edited": True})
    song = song.model_copy(update=update)
    before = record.data
    apply_song(record, song)
    if record.data != before:
        content_changed_by_owner(record, user)
    if isPublic is not None:
        set_visibility(record, user, isPublic)
    # File gốc từ Kaggle không còn khớp nội dung đã sửa -> bỏ, export sẽ sinh lại từ Song.
    storage = request.app.state.storage
    for attr in ("midi_key", "musicxml_key"):
        key = getattr(record, attr)
        if key:
            storage.delete(key)
            setattr(record, attr, None)
    session.add(record)
    session.commit()
    return record.data


class VisibilityBody(BaseModel):
    public: bool


@router.post("/{song_id}/visibility")
def change_visibility(
    song_id: str,
    body: VisibilityBody,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    """Chủ bài: bật = đề nghị công khai (chờ admin duyệt), tắt = riêng tư ngay. Admin: đổi ngay."""
    record = get_writable(session, song_id, user)
    set_visibility(record, user, body.public)
    session.add(record)
    session.commit()
    session.refresh(record)
    return song_summary(record, session.get(User, record.owner_id), user)


class ReportBody(BaseModel):
    name: str = PydField(min_length=2, max_length=120)
    email: str = PydField(max_length=254)
    reason: str = PydField(min_length=20, max_length=4000)
    evidenceUrl: Optional[str] = PydField(default=None, max_length=1000)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not _EMAIL_RE.match(v):
            raise ValueError("Email không hợp lệ")
        return v


@router.post("/{song_id}/report", status_code=status.HTTP_201_CREATED)
def report_copyright(
    song_id: str,
    body: ReportBody,
    request: Request,
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
) -> dict:
    """Báo vi phạm bản quyền cho một bài xem được (không cần đăng nhập). Admin xử lý ở trang Quản trị."""
    settings = request.app.state.settings
    record = get_readable(session, song_id, user)
    ip = client_ip(request)
    retry = rate_limit.ip_blocked(
        session, "copyright_report", ip, max_count=settings.report_max_per_ip, window_minutes=settings.report_window_minutes
    )
    if retry is not None:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Bạn đã gửi nhiều báo cáo, vui lòng thử lại sau.",
            headers={"Retry-After": str(retry)},
        )
    rate_limit.record(session, "copyright_report", body.email, ip, success=True, commit=False)
    evidence = (body.evidenceUrl or "").strip() or None
    if evidence and not evidence.lower().startswith(("http://", "https://")):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Đường dẫn bằng chứng phải bắt đầu bằng http:// hoặc https://")
    report = CopyrightReport(
        song_id=record.id,
        song_title=record.title,
        reporter_id=user.id if user else None,
        name=body.name.strip(),
        email=body.email,
        reason=body.reason.strip(),
        evidence_url=evidence,
    )
    session.add(report)
    session.commit()
    session.refresh(report)
    return {"id": report.id, "status": report.status}


@router.delete("/{song_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_song(
    song_id: str,
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> Response:
    record = get_writable(session, song_id, user)
    delete_song_record(session, request.app.state.storage, record)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _export(record: SongRecord, request: Request, key_attr: str, build, media_type: str, ext: str) -> Response:
    storage = request.app.state.storage
    key = getattr(record, key_attr)
    if key and storage.exists(key):
        content = storage.read_bytes(key)
    else:
        try:
            content = build(Song.model_validate(record.data))
        except ExportError as e:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{record.id}.{ext}"'},
    )


def _get_downloadable(session: Session, song_id: str, user: Optional[User], settings) -> SongRecord:
    record = get_readable(session, song_id, user)
    if user is None or not (user.is_admin or user.id == record.owner_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ người tải bài lên mới tải được file của bài này")
    _ensure_unlocked(session, record, user, settings)
    return record


@router.get("/{song_id}/export.mid")
def export_midi(
    song_id: str,
    request: Request,
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
) -> Response:
    # Tải file về máy chỉ dành cho chủ bài và admin: người khác xem/học được bài công khai nhưng không tải bản nhạc
    # đi phân phối tiếp (giảm rủi ro bản quyền, khách yêu cầu 2026-09-19).
    record = _get_downloadable(session, song_id, user, request.app.state.settings)
    return _export(record, request, "midi_key", song_to_midi_bytes, "audio/midi", "mid")


@router.get("/{song_id}/export.musicxml")
def export_musicxml(
    song_id: str,
    request: Request,
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
    difficulty: Optional[Literal["easy", "normal", "hard"]] = Query(
        None, description="Có thì xuất bản nhạc piano hai khuông theo bản phối độ khó này (để hiện sheet khi học)"
    ),
) -> Response:
    record = get_readable(session, song_id, user)
    if difficulty is not None:
        _ensure_unlocked(session, record, user, request.app.state.settings)
        try:
            content = song_to_piano_sheet_bytes(Song.model_validate(record.data), difficulty)
        except ExportError as e:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
        return Response(
            content=content,
            media_type="application/vnd.recordare.musicxml+xml",
            headers={"Content-Disposition": f'inline; filename="{record.id}-{difficulty}.musicxml"'},
        )
    record = _get_downloadable(session, song_id, user, request.app.state.settings)
    return _export(
        record, request, "musicxml_key", song_to_musicxml_bytes,
        "application/vnd.recordare.musicxml+xml", "musicxml",
    )


__all__ = ["router", "utcnow"]

# ---------------------------------------------------------------------------
# Ảnh bìa bài hát (user 2026-10-25: "cho thêm phần sửa hình ảnh bài")
# ---------------------------------------------------------------------------

COVER_TYPES = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}


@router.put("/{song_id}/cover")
async def set_cover(
    song_id: str,
    request: Request,
    file: UploadFile = File(...),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    """Đặt ảnh bìa (PNG/JPEG/WebP, kiểm bằng chữ ký đầu file, không tin đuôi file). Chỉ chủ bài hoặc admin.

    Bài đang công khai mà chủ bài đổi ảnh thì quay về chờ duyệt như khi sửa nội dung: ảnh bìa hiện cho mọi người xem.
    """
    settings = request.app.state.settings
    record = get_writable(session, song_id, user)
    data = await file.read(settings.cover_max_bytes + 1)
    if len(data) > settings.cover_max_bytes:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE, f"Ảnh quá lớn (tối đa {settings.cover_max_bytes // (1024 * 1024)} MB)"
        )
    ext = image_ext(data)
    if ext is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Chỉ nhận ảnh PNG, JPEG hoặc WebP")
    storage = request.app.state.storage
    old = record.cover_key
    key = f"songs/{record.id}/cover-{new_id()}.{ext}"
    storage.save_bytes(key, data)
    record.cover_key = key
    content_changed_by_owner(record, user)
    session.add(record)
    session.commit()
    if old and old != key:
        storage.delete(old)
    return {"coverUrl": cover_url(record), "publishState": record.publish_state}


@router.delete("/{song_id}/cover", status_code=status.HTTP_204_NO_CONTENT)
def remove_cover(
    song_id: str,
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> Response:
    """Bỏ ảnh bìa: thư viện quay về hình nốt nhạc của bài."""
    record = get_writable(session, song_id, user)
    old = record.cover_key
    if old:
        record.cover_key = None
        session.add(record)
        session.commit()
        request.app.state.storage.delete(old)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{song_id}/cover")
def get_cover(
    song_id: str,
    request: Request,
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
) -> Response:
    """Ảnh bìa, cùng quyền đọc với bài (bài riêng tư thì web tải kèm token). URL có `v` đổi theo file nên cache lâu."""
    record = get_readable(session, song_id, user, with_data=False)
    if not record.cover_key:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bài chưa có ảnh bìa")
    ext = record.cover_key.rsplit(".", 1)[-1]
    try:
        data = request.app.state.storage.read_bytes(record.cover_key)
    except Exception as exc:  # file mất (đổi máy chủ lưu trữ...): coi như chưa có ảnh, web vẽ hình nốt
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không đọc được ảnh bìa") from exc
    cache = "public" if record.is_public else "private"
    return Response(
        content=data,
        media_type=COVER_TYPES.get(ext, "application/octet-stream"),
        headers={"Cache-Control": f"{cache}, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"},
    )

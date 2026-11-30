"""Hoàn tất job phân tích: validate song.json, tạo bài hát, lưu file kèm theo."""

from __future__ import annotations

from typing import Any, Optional

from sqlmodel import Session

from app.models import Job, PlanPeriod, SongRecord, iso_utc, new_id, utcnow
from app.services.songs import new_record
from app.services.storage import Storage
from app.song_schema import Song


def job_to_dict(job: Job) -> dict[str, Any]:
    return {
        "id": job.id,
        "title": job.title,
        "artist": job.artist,
        "kind": job.kind,
        "status": job.status,
        "message": job.message,
        "error": job.error,
        "timings": job.timings or {},
        "songId": job.song_id,
        "dispatcher": job.dispatcher,
        "inputDurationSec": job.input_duration_sec,
        "createdAt": iso_utc(job.created_at),
        "updatedAt": iso_utc(job.updated_at),
        "startedAt": iso_utc(job.started_at),
        "finishedAt": iso_utc(job.finished_at),
    }


def complete_job_with_song(
    session: Session,
    storage: Storage,
    job: Job,
    song_json: bytes,
    *,
    midi: Optional[bytes] = None,
    musicxml: Optional[bytes] = None,
    analysis_log: Optional[bytes] = None,
    extra_timings: Optional[dict[str, Any]] = None,
    delete_input: bool = False,
    message: str = "Phân tích xong",
) -> SongRecord:
    """Ném `pydantic.ValidationError` nếu song.json sai schema (không thay đổi gì trong DB).

    `delete_input=True`: xóa file audio gốc `jobs/{job_id}/` sau khi đã lưu bài (dữ liệu cá nhân, không cần giữ).
    """
    song = Song.model_validate_json(song_json)
    song = song.model_copy(update={"id": new_id()})
    record = new_record(song, job.owner_id, job_id=job.id)
    record.rights_confirmed_at = job.rights_confirmed_at
    if job.period_id is not None:
        period = session.get(PlanPeriod, job.period_id)
        if period is not None and period.kind == "song_pack":
            # Bài phân tích bằng lượt Pay-per-song: hết kỳ thì khóa luyện tập (services/billing.song_locked).
            record.pack_period_id = period.id
    prefix = f"songs/{record.id}"
    if midi:
        storage.save_bytes(f"{prefix}/song.mid", midi)
        record.midi_key = f"{prefix}/song.mid"
    if musicxml:
        storage.save_bytes(f"{prefix}/song.musicxml", musicxml)
        record.musicxml_key = f"{prefix}/song.musicxml"
    if analysis_log:
        storage.save_bytes(f"{prefix}/analysis_log.json", analysis_log)
        record.analysis_log_key = f"{prefix}/analysis_log.json"
    session.add(record)

    now = utcnow()
    job.status = "succeeded"
    job.song_id = record.id
    job.error = None
    job.message = message
    job.finished_at = now
    job.updated_at = now
    if extra_timings:
        job.timings = {**(job.timings or {}), **extra_timings}
    session.add(job)
    session.commit()
    session.refresh(record)
    if delete_input:
        storage.delete(f"jobs/{job.id}")
    return record

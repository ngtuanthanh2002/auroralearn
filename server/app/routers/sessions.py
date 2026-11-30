from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func
from sqlalchemy.orm import defer
from sqlmodel import Session, select

from app.auth import get_current_user
from app.db import get_session
from app.models import PracticeSession, SongRecord, User, iso_utc, to_utc_naive
from app.schemas import SessionIn
from app.services.classes import record_practice
from app.services.songs import get_readable

router = APIRouter(prefix="/sessions", tags=["sessions"])


def session_to_dict(s: PracticeSession, include_events: bool, event_count: Optional[int] = None) -> dict:
    out = {
        "id": s.id,
        "songId": s.song_id,
        "difficulty": s.difficulty,
        "mode": s.mode,
        "tempoFactor": s.tempo_factor,
        "hand": s.hand,
        "inputSource": s.input_source,
        "startedAt": iso_utc(s.started_at),
        "durationSec": s.duration_sec,
        "rangeStart": s.range_start,
        "rangeEnd": s.range_end,
        "result": {
            "overall": s.overall,
            "noteAccuracy": s.note_accuracy,
            "precision": s.precision,
            "f1": s.f1,
            "timing": s.timing,
        },
        "noteEventCount": event_count if event_count is not None else len(s.note_events or []),
        "createdAt": iso_utc(s.created_at),
    }
    if include_events:
        out["noteEvents"] = s.note_events
    return out


@router.post("", status_code=status.HTTP_201_CREATED)
def create_session(
    body: SessionIn,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    get_readable(session, body.songId, user, with_data=False)  # chỉ kiểm quyền đọc
    record = PracticeSession(
        user_id=user.id,
        song_id=body.songId,
        difficulty=body.difficulty,
        mode=body.mode,
        tempo_factor=body.tempoFactor,
        hand=body.hand,
        input_source=body.inputSource,
        started_at=to_utc_naive(body.startedAt),
        duration_sec=body.durationSec,
        range_start=body.rangeStart,
        range_end=body.rangeEnd,
        overall=body.result.overall,
        note_accuracy=body.result.noteAccuracy,
        precision=body.result.precision,
        f1=body.result.f1,
        timing=body.result.timing.model_dump(),
        note_events=[e.model_dump() for e in body.noteEvents],
    )
    session.add(record)
    # flush để có id buổi tập trước khi gắn vào kết quả bài giao; commit một lần cho cả hai.
    session.flush()
    updated = record_practice(session, record, user)
    session.commit()
    session.refresh(record)
    return {**session_to_dict(record, include_events=False), "assignmentsUpdated": updated}


@router.get("")
def list_sessions(
    songId: Optional[str] = None,
    includeEvents: bool = False,
    limit: int = Query(100, ge=1, le=1000),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> list[dict]:
    """Danh sách buổi tập mới nhất trước. Kèm `songTitle` (bài người dùng còn đọc được) để trang Tiến độ khỏi phải tải
    cả thư viện chỉ để lấy tên bài.

    Không yêu cầu `includeEvents` thì KHÔNG nạp cột `note_events` (tới 50.000 sự kiện mỗi buổi): số sự kiện đếm bằng SQL.
    """
    stmt = select(PracticeSession).where(PracticeSession.user_id == user.id)
    if songId:
        stmt = stmt.where(PracticeSession.song_id == songId)
    if not includeEvents:
        stmt = stmt.options(defer(PracticeSession.note_events))  # type: ignore[arg-type]
    rows = session.exec(stmt.order_by(PracticeSession.started_at.desc()).limit(limit)).all()  # type: ignore[attr-defined]
    ids = [r.id for r in rows]

    counts: dict[str, int] = {}
    if ids and not includeEvents:
        dialect = session.get_bind().dialect.name
        length = func.jsonb_array_length if dialect == "postgresql" else func.json_array_length
        counts = {
            sid: int(n or 0)
            for sid, n in session.exec(
                select(PracticeSession.id, length(PracticeSession.note_events)).where(
                    PracticeSession.id.in_(ids)  # type: ignore[attr-defined]
                )
            ).all()
        }

    titles: dict[str, str] = {}
    song_ids = {r.song_id for r in rows}
    if song_ids:
        for sid, title, is_public, owner_id in session.exec(
            select(SongRecord.id, SongRecord.title, SongRecord.is_public, SongRecord.owner_id).where(
                SongRecord.id.in_(song_ids)  # type: ignore[attr-defined]
            )
        ).all():
            if is_public or user.is_admin or owner_id == user.id:
                titles[sid] = title

    out = []
    for r in rows:
        d = session_to_dict(r, includeEvents, None if includeEvents else counts.get(r.id, 0))
        d["songTitle"] = titles.get(r.song_id)
        out.append(d)
    return out

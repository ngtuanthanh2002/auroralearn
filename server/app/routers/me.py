from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from app.auth import get_current_user
from app.db import get_session
from app.models import PracticeSession, SongRecord, User, utcnow
from app.services.personalization import SongInfo, build_profile, build_recommendations
from app.services.songs import can_read

router = APIRouter(prefix="/me", tags=["personalization"])


def _load(session: Session, user: User) -> tuple[list[PracticeSession], dict[str, SongInfo]]:
    sessions = list(session.exec(select(PracticeSession).where(PracticeSession.user_id == user.id)).all())
    song_ids = {s.song_id for s in sessions}
    songs: dict[str, SongInfo] = {}
    if song_ids:
        for rec in session.exec(select(SongRecord).where(SongRecord.id.in_(song_ids))).all():  # type: ignore[attr-defined]
            if can_read(rec, user):
                songs[rec.id] = SongInfo.from_song_data(rec.id, rec.title, rec.data)
    return sessions, songs


@router.get("/profile")
def profile(session: Session = Depends(get_session), user: User = Depends(get_current_user)) -> dict:
    sessions, songs = _load(session, user)
    return {"userId": user.id, **build_profile(sessions, songs, utcnow())}


@router.get("/summary")
def summary(session: Session = Depends(get_session), user: User = Depends(get_current_user)) -> dict:
    """Hồ sơ + gợi ý trong MỘT lần đọc lịch sử. Trang Tiến độ trước đây gọi hai endpoint riêng, mỗi cái tự nạp toàn bộ
    buổi tập (kèm note_events) của người dùng, tức là đọc hai lần cùng một dữ liệu nặng nhất."""
    sessions, songs = _load(session, user)
    now = utcnow()
    return {
        "profile": {"userId": user.id, **build_profile(sessions, songs, now)},
        "recommendations": build_recommendations(sessions, songs, now),
    }


@router.get("/recommendations")
def recommendations(session: Session = Depends(get_session), user: User = Depends(get_current_user)) -> list[dict]:
    sessions, songs = _load(session, user)
    return build_recommendations(sessions, songs, utcnow())

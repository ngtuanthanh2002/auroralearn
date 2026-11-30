"""Đánh giá trải nghiệm sau khi chơi xong một bài (khách yêu cầu 2026-10-05).

Người chưa đăng nhập cũng gửi được: khách vãng lai chơi bài mẫu là nhóm cần nghe ý kiến nhất. Chặn theo IP để một
người không làm lệch số liệu. Admin xem và xuất CSV ở `/admin/feedback`.
"""

from __future__ import annotations

from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field, field_validator
from sqlmodel import Session

from app.auth import get_current_user_optional
from app.db import get_session
from app.models import Feedback, User
from app.services import rate_limit
from app.services.rate_limit import client_ip
from app.services.songs import get_readable

router = APIRouter(prefix="/feedback", tags=["feedback"])

# Thẻ chọn nhanh. Cố định ở máy chủ để thống kê đếm được (web hiển thị nhãn tiếng Việt cùng mã).
FEEDBACK_TAGS = (
    "easy",  # Dễ dùng
    "scoring_accurate",  # Chấm điểm đúng
    "sound_good",  # Âm thanh hay
    "notes_clear",  # Nốt rơi dễ theo
    "helpful",  # Giúp tôi tiến bộ
    "scoring_wrong",  # Chấm chưa đúng
    "sound_lag",  # Âm thanh trễ hoặc rè
    "confusing",  # Khó hiểu cách dùng
    "camera_hard",  # Camera khó dùng
    "slow",  # Web chậm
)


class FeedbackIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    tags: list[str] = Field(default_factory=list, max_length=len(FEEDBACK_TAGS))
    comment: Optional[str] = Field(default=None, max_length=1000)
    allowQuote: bool = False
    songId: Optional[str] = Field(default=None, max_length=64)
    sessionId: Optional[str] = Field(default=None, max_length=64)
    mode: Optional[Literal["play", "wait"]] = None
    instrument: Optional[Literal["piano", "dan-tranh", "dan-nguyet", "guitar"]] = None
    inputSource: Optional[str] = Field(default=None, max_length=32)
    score: Optional[float] = Field(default=None, ge=0, le=100)

    @field_validator("tags")
    @classmethod
    def _tags(cls, v: list[str]) -> list[str]:
        unknown = [t for t in v if t not in FEEDBACK_TAGS]
        if unknown:
            raise ValueError(f"Thẻ không hợp lệ: {', '.join(unknown)}")
        return list(dict.fromkeys(v))  # bỏ trùng, giữ thứ tự


@router.post("", status_code=status.HTTP_201_CREATED)
def create_feedback(
    body: FeedbackIn,
    request: Request,
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
) -> dict:
    settings = request.app.state.settings
    ip = client_ip(request)
    retry = rate_limit.ip_blocked(
        session, "feedback", ip, max_count=settings.feedback_max_per_ip, window_minutes=settings.feedback_window_minutes
    )
    if retry is not None:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Bạn đã gửi nhiều đánh giá, vui lòng thử lại sau.",
            headers={"Retry-After": str(retry)},
        )

    # Chỉ ghi tên bài khi người gửi đọc được bài đó: không để ai dò tên bài riêng tư của người khác qua mã bài.
    song_id = song_title = None
    if body.songId:
        try:
            record = get_readable(session, body.songId, user, with_data=False)
            song_id, song_title = record.id, record.title
        except HTTPException:
            pass  # bài đã xóa hoặc không có quyền: vẫn nhận đánh giá, chỉ không gắn bài

    comment = (body.comment or "").strip() or None
    rate_limit.record(session, "feedback", user.email if user else "", ip, success=True, commit=False)
    fb = Feedback(
        user_id=user.id if user else None,
        ip=ip,
        rating=body.rating,
        tags=body.tags,
        comment=comment,
        allow_quote=body.allowQuote and comment is not None,
        song_id=song_id,
        song_title=song_title,
        session_id=body.sessionId,
        mode=body.mode,
        instrument=body.instrument,
        input_source=body.inputSource,
        score=body.score,
    )
    session.add(fb)
    session.commit()
    session.refresh(fb)
    return {"id": fb.id}

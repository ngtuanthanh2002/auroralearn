"""Tiến độ Học cơ bản (khách 2026-11-22: "học xong bài 1 cái đi map lên bài 2 rồi dần dần").

Danh sách bài và luật mở khóa nằm ở web (lib/lessons/basics.ts, lib/lessons/progress.ts); máy chủ chỉ lưu bài nào đã
hoàn thành cho tài khoản nào, để đổi máy vẫn còn. Mã bài chỉ nhận chữ thường, số, gạch nối (tối đa 64 ký tự) và mỗi tài
khoản tối đa `MAX_LESSONS_PER_USER` dòng để không ai nhồi rác.
"""

from __future__ import annotations

import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlmodel import Session, select

from app.auth import get_current_user
from app.db import get_session
from app.models import LessonProgress, User, iso_utc, utcnow

router = APIRouter(prefix="/lessons", tags=["lessons"])

LESSON_ID = re.compile(r"^[a-z0-9-]{1,64}$")
MAX_LESSONS_PER_USER = 100


class ProgressIn(BaseModel):
    lessonId: str = Field(min_length=1, max_length=64)
    score: Optional[float] = Field(default=None, ge=0, le=100)


def progress_to_dict(p: LessonProgress) -> dict:
    return {
        "lessonId": p.lesson_id,
        "completedAt": iso_utc(p.completed_at),
        "attempts": p.attempts,
        "bestScore": p.best_score,
    }


@router.get("/progress")
def list_progress(session: Session = Depends(get_session), user: User = Depends(get_current_user)) -> dict:
    rows = session.exec(
        select(LessonProgress).where(LessonProgress.user_id == user.id).order_by(LessonProgress.completed_at)
    ).all()
    return {"items": [progress_to_dict(r) for r in rows]}


@router.post("/progress", status_code=status.HTTP_200_OK)
def upsert_progress(
    body: ProgressIn, session: Session = Depends(get_session), user: User = Depends(get_current_user)
) -> dict:
    if not LESSON_ID.match(body.lessonId):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Mã bài không hợp lệ")
    row = session.exec(
        select(LessonProgress).where(LessonProgress.user_id == user.id, LessonProgress.lesson_id == body.lessonId)
    ).first()
    now = utcnow()
    if row is None:
        count = session.exec(
            select(func.count()).select_from(LessonProgress).where(LessonProgress.user_id == user.id)
        ).one()
        if count >= MAX_LESSONS_PER_USER:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Quá nhiều bài đã lưu")
        row = LessonProgress(user_id=user.id, lesson_id=body.lessonId, completed_at=now, attempts=1, best_score=body.score)
        session.add(row)
    else:
        row.attempts += 1
        if body.score is not None and (row.best_score is None or body.score > row.best_score):
            row.best_score = body.score
        row.updated_at = now
    session.commit()
    session.refresh(row)
    return progress_to_dict(row)

"""Email nhắc luyện tập (quyền lợi Premium trong file gói dịch vụ khách gửi 2026-11-19).

Ai được nhắc: người đang trong một kỳ Premium, chưa tắt nhắc, đã `practice_reminder_idle_days` ngày không có buổi tập nào
(chưa tập lần nào thì tính từ lúc bắt đầu kỳ). Sau một lần nhắc, phải tập lại rồi bỏ tiếp mới được nhắc lại; vẫn không tập
thì `practice_reminder_repeat_days` ngày sau mới nhắc lần nữa. Số ngày là quyết định sản phẩm (khách không ghi), đặt bằng
biến môi trường.

Chạy trong một luồng nền của tiến trình API (production chạy `--workers 1`, xem Dockerfile), quét mỗi giờ.
"""

from __future__ import annotations

import logging
import threading
from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy import func
from sqlmodel import Session, select

from app.config import Settings
from app.models import PlanPeriod, PracticeSession, User, utcnow
from app.services.email import EmailQueue
from app.services.email_templates import practice_reminder

log = logging.getLogger("pianoai.reminders")


def due_reminders(session: Session, settings: Settings, now: Optional[datetime] = None) -> list[tuple[User, int]]:
    """(người dùng, số ngày đã bỏ tập) của những người cần nhắc ngay bây giờ. Ba truy vấn, không phụ thuộc số người."""
    now = now or utcnow()
    live = session.exec(
        select(PlanPeriod.user_id, func.min(PlanPeriod.starts_at))
        .where(PlanPeriod.kind == "premium", PlanPeriod.starts_at <= now, PlanPeriod.ends_at > now)
        .group_by(PlanPeriod.user_id)
    ).all()
    started = {int(uid): st for uid, st in live}
    if not started:
        return []
    users = session.exec(
        select(User).where(User.id.in_(started), User.practice_reminders == True, User.is_admin == False)  # type: ignore[union-attr]  # noqa: E712
    ).all()
    last = dict(
        session.exec(
            select(PracticeSession.user_id, func.max(PracticeSession.created_at))
            .where(PracticeSession.user_id.in_(started))  # type: ignore[union-attr]
            .group_by(PracticeSession.user_id)
        ).all()
    )
    idle_after = timedelta(days=settings.practice_reminder_idle_days)
    repeat_after = timedelta(days=settings.practice_reminder_repeat_days)
    out: list[tuple[User, int]] = []
    for user in users:
        activity = last.get(user.id) or started[user.id]
        if now - activity < idle_after:
            continue
        reminded = user.practice_reminded_at
        if reminded is not None and reminded >= activity and now - reminded < repeat_after:
            continue
        out.append((user, int((now - activity).total_seconds() // 86400)))
    return out


def send_due_reminders(engine, settings: Settings, emails: EmailQueue, now: Optional[datetime] = None) -> int:
    now = now or utcnow()
    web = settings.web_base_url.rstrip("/")
    with Session(engine) as session:
        due = due_reminders(session, settings, now)
        for user, days in due:
            user.practice_reminded_at = now
            session.add(user)
        session.commit()
        for user, days in due:
            emails.enqueue(practice_reminder(user.email, max(days, 1), f"{web}/library", f"{web}/progress"))
    if due:
        log.info("Đã xếp %d thư nhắc luyện tập", len(due))
    return len(due)


class ReminderLoop:
    def __init__(self, engine, settings: Settings, emails: EmailQueue) -> None:
        self._engine = engine
        self._settings = settings
        self._emails = emails
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def start(self) -> None:
        if self._thread is not None:
            return
        self._thread = threading.Thread(target=self._run, name="pianoai-reminders", daemon=True)
        self._thread.start()

    def stop(self, timeout: float = 5.0) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout)

    def _run(self) -> None:
        # Chờ một phút sau khi khởi động (container mới lên thường đang chạy migration, nạp bài mẫu).
        if self._stop.wait(60):
            return
        while not self._stop.is_set():
            try:
                send_due_reminders(self._engine, self._settings, self._emails)
            except Exception:  # noqa: BLE001 - lỗi CSDL tạm thời không được làm chết luồng
                log.exception("Quét nhắc luyện tập lỗi")
            if self._stop.wait(self._settings.practice_reminder_interval_sec):
                return

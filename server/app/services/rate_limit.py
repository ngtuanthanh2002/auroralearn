"""Giới hạn số lần đăng nhập sai / đăng ký theo email và IP, lưu trong bảng core_piano_login_attempts.

Lưu trong CSDL (không lưu RAM) để giữ nguyên khi khởi động lại container. Mọi ngưỡng đọc từ Settings
(giá trị khởi điểm, cần tinh chỉnh).
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Optional

from fastapi import Request
from sqlalchemy import func
from sqlmodel import Session, delete, select

from app.config import Settings
from app.models import LoginAttempt, utcnow

# Bản ghi cũ hơn mốc này bị xoá khi ghi bản ghi mới.
RETENTION = timedelta(days=1)


def client_ip(request: Request) -> str:
    """IP client. Sau reverse proxy, uvicorn chạy với --proxy-headers để request.client là IP thật."""
    return (request.client.host if request.client else None) or "unknown"


def _retry_after(oldest: Optional[datetime], window: timedelta, now: datetime) -> int:
    if oldest is None:
        return int(window.total_seconds())
    return max(1, int((oldest + window - now).total_seconds()) + 1)


def login_blocked(session: Session, settings: Settings, email: str, ip: str) -> Optional[int]:
    """Trả số giây phải chờ nếu đang bị chặn, None nếu được phép thử."""
    now = utcnow()
    window = timedelta(minutes=settings.login_window_minutes)
    since = now - window

    last_success = session.exec(
        select(func.max(LoginAttempt.created_at)).where(
            LoginAttempt.email == email, LoginAttempt.kind == "login", LoginAttempt.success == True  # noqa: E712
        )
    ).one()
    start = max(since, last_success) if last_success else since
    count, oldest = session.exec(
        select(func.count(), func.min(LoginAttempt.created_at)).where(
            LoginAttempt.email == email,
            LoginAttempt.kind == "login",
            LoginAttempt.success == False,  # noqa: E712
            LoginAttempt.created_at > start,
        )
    ).one()
    if count >= settings.login_max_failures_per_email:
        return _retry_after(oldest, window, now)

    count_ip, oldest_ip = session.exec(
        select(func.count(), func.min(LoginAttempt.created_at)).where(
            LoginAttempt.ip == ip,
            LoginAttempt.kind == "login",
            LoginAttempt.success == False,  # noqa: E712
            LoginAttempt.created_at > since,
        )
    ).one()
    if count_ip >= settings.login_max_failures_per_ip:
        return _retry_after(oldest_ip, window, now)
    return None


def register_blocked(session: Session, settings: Settings, ip: str) -> Optional[int]:
    now = utcnow()
    window = timedelta(minutes=settings.register_window_minutes)
    count, oldest = session.exec(
        select(func.count(), func.min(LoginAttempt.created_at)).where(
            LoginAttempt.ip == ip, LoginAttempt.kind == "register", LoginAttempt.created_at > now - window
        )
    ).one()
    if count >= settings.register_max_per_ip:
        return _retry_after(oldest, window, now)
    return None


def ip_blocked(session: Session, kind: str, ip: str, *, max_count: int, window_minutes: int) -> Optional[int]:
    """Đếm mọi lần gọi `kind` từ IP trong cửa sổ (không phân biệt thành/bại). Dùng cho endpoint tốn CPU."""
    now = utcnow()
    window = timedelta(minutes=window_minutes)
    count, oldest = session.exec(
        select(func.count(), func.min(LoginAttempt.created_at)).where(
            LoginAttempt.ip == ip, LoginAttempt.kind == kind, LoginAttempt.created_at > now - window
        )
    ).one()
    return _retry_after(oldest, window, now) if count >= max_count else None


def key_failures_blocked(
    session: Session, kind: str, key: str, *, max_count: int, window_minutes: int
) -> Optional[int]:
    """Đếm lần THẤT BẠI của `kind` theo khóa (lưu ở cột email, ví dụ "user:12") trong cửa sổ; đủ ngưỡng thì trả số giây chờ."""
    now = utcnow()
    window = timedelta(minutes=window_minutes)
    count, oldest = session.exec(
        select(func.count(), func.min(LoginAttempt.created_at)).where(
            LoginAttempt.email == key,
            LoginAttempt.kind == kind,
            LoginAttempt.success == False,  # noqa: E712
            LoginAttempt.created_at > now - window,
        )
    ).one()
    return _retry_after(oldest, window, now) if count >= max_count else None


def record(session: Session, kind: str, email: str, ip: str, *, success: bool, commit: bool = True) -> None:
    now = utcnow()
    session.exec(delete(LoginAttempt).where(LoginAttempt.created_at < now - RETENTION))  # type: ignore[call-overload]
    session.add(LoginAttempt(kind=kind, email=email, ip=ip, success=success, created_at=now))
    if commit:
        session.commit()

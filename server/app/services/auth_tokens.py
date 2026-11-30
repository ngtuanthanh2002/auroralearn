"""Token một lần dùng gửi qua email: đặt lại mật khẩu và xác minh email.

Chỉ lưu băm SHA-256 trong cơ sở dữ liệu. Token gốc chỉ xuất hiện một lần, trong liên kết gửi tới
hộp thư người dùng, nên kể cả người đọc được cơ sở dữ liệu cũng không dựng lại được liên kết.
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta
from typing import Optional
from urllib.parse import quote

from sqlmodel import Session, delete, select

from app.config import Settings
from app.models import AuthToken, User, utcnow

# 32 byte ngẫu nhiên -> chuỗi 43 ký tự an toàn cho URL.
TOKEN_BYTES = 32
# Token hết hạn quá lâu thì dọn đi khi phát token mới.
RETENTION = timedelta(days=7)


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def issue(session: Session, user: User, kind: str, ttl: timedelta, now: Optional[datetime] = None) -> str:
    """Phát token mới và VÔ HIỆU HÓA mọi token cùng loại chưa dùng của người này.

    Không commit: người gọi commit chung với các thay đổi khác.
    """
    now = now or utcnow()
    session.exec(delete(AuthToken).where(AuthToken.created_at < now - RETENTION))  # type: ignore[call-overload]
    session.exec(
        delete(AuthToken).where(  # type: ignore[call-overload]
            AuthToken.user_id == user.id, AuthToken.kind == kind, AuthToken.used_at == None  # noqa: E711
        )
    )
    raw = secrets.token_urlsafe(TOKEN_BYTES)
    session.add(
        AuthToken(user_id=user.id, kind=kind, token_hash=hash_token(raw), expires_at=now + ttl, created_at=now)
    )
    return raw


def consume(session: Session, kind: str, raw: str, now: Optional[datetime] = None) -> Optional[User]:
    """Đổi token lấy người dùng và đánh dấu đã dùng. Trả None nếu sai, hết hạn hoặc đã dùng rồi."""
    now = now or utcnow()
    if not raw:
        return None
    token = session.exec(
        select(AuthToken).where(AuthToken.token_hash == hash_token(raw), AuthToken.kind == kind)
    ).first()
    if token is None or token.used_at is not None or token.expires_at <= now:
        return None
    user = session.get(User, token.user_id)
    if user is None:
        return None
    token.used_at = now
    session.add(token)
    return user


def reset_url(settings: Settings, raw: str) -> str:
    return f"{settings.web_base_url.rstrip('/')}/reset-password?token={quote(raw)}"


def verify_url(settings: Settings, raw: str) -> str:
    return f"{settings.web_base_url.rstrip('/')}/verify-email?token={quote(raw)}"

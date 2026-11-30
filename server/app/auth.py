"""Xác thực: băm mật khẩu (pwdlib 0.3.1, Argon2) + JWT access token (PyJWT 2.14.0).

API đã verify từ source trong venv:
- `pwdlib.PasswordHash.recommended()` -> Argon2; `.hash(password)`, `.verify(password, hash)`.
- `jwt.encode(payload, key, algorithm=...)`, `jwt.decode(token, key, algorithms=[...])`, `jwt.PyJWTError`.
- `fastapi.security.HTTPBearer(auto_error=False)` trả `HTTPAuthorizationCredentials | None`.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from sqlmodel import Session

from app.config import Settings
from app.db import get_session
from app.models import User

_password_hash = PasswordHash.recommended()
_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return _password_hash.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _password_hash.verify(password, password_hash)
    except Exception:  # hash hỏng/không nhận dạng được
        return False


def create_access_token(user_id: int, settings: Settings, token_version: int = 0) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "tv": token_version,  # đổi mật khẩu -> tăng token_version -> token cũ hết hiệu lực
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str, settings: Settings) -> Optional[tuple[int, int]]:
    """Trả (user_id, token_version) hoặc None nếu token hỏng/hết hạn."""
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        return int(payload["sub"]), int(payload.get("tv", 0))
    except (jwt.PyJWTError, KeyError, ValueError, TypeError):
        return None


def get_current_user_optional(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
    session: Session = Depends(get_session),
) -> Optional[User]:
    if credentials is None:
        return None
    decoded = decode_access_token(credentials.credentials, request.app.state.settings)
    if decoded is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token không hợp lệ hoặc đã hết hạn")
    user_id, token_version = decoded
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Tài khoản không tồn tại")
    if token_version != user.token_version:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Phiên đăng nhập đã hết hiệu lực do đổi mật khẩu")
    return user


def get_current_user(user: Optional[User] = Depends(get_current_user_optional)) -> User:
    if user is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Cần đăng nhập", headers={"WWW-Authenticate": "Bearer"}
        )
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if not user.is_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ admin được phép")
    return user

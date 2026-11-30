"""Xác thực ID token của Đăng nhập bằng Google.

Theo tài liệu Google (developers.google.com/identity/gsi/web/guides/verify-google-id-token, đọc 2026-11-09): kiểm chữ ký
bằng khóa công khai JWKS, `aud` là Client ID của mình, `iss` là `accounts.google.com` hoặc `https://accounts.google.com`,
`exp` chưa qua. Google không khuyên dùng endpoint tokeninfo cho production nên ở đây tự kiểm bằng PyJWT.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import jwt
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientConnectionError, PyJWTError

GOOGLE_ISSUERS = ("accounts.google.com", "https://accounts.google.com")


class GoogleTokenError(Exception):
    """ID token không hợp lệ."""


class GoogleUnavailableError(Exception):
    """Không lấy được khóa công khai của Google (lỗi mạng), không phải lỗi của token."""


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    email_verified: bool


@lru_cache(maxsize=4)
def _jwks_client(url: str) -> PyJWKClient:
    return PyJWKClient(url, cache_jwk_set=True, lifespan=3600, timeout=5)


def _signing_key(token: str, jwks_url: str) -> Any:
    return _jwks_client(jwks_url).get_signing_key_from_jwt(token).key


def verify_id_token(token: str, client_id: str, jwks_url: str) -> GoogleIdentity:
    try:
        key = _signing_key(token, jwks_url)
        claims = jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=GOOGLE_ISSUERS,
            options={"require": ["exp", "iss", "aud", "sub"]},
        )
    except PyJWKClientConnectionError as e:
        raise GoogleUnavailableError(str(e)) from e
    except PyJWTError as e:
        raise GoogleTokenError(str(e)) from e
    email = str(claims.get("email") or "").strip().lower()
    if not email:
        raise GoogleTokenError("Token không có email")
    return GoogleIdentity(sub=str(claims["sub"]), email=email, email_verified=claims.get("email_verified") in (True, "true"))

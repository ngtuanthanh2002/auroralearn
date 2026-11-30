"""Đăng nhập Google: kiểm ID token (ký bằng khóa RSA tạo trong test) và các nhánh tạo / liên kết tài khoản."""

from __future__ import annotations

import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from jwt.exceptions import PyJWKClientConnectionError
from sqlmodel import Session, select

from app.models import User
from app.services import google_auth
from tests.conftest import bearer, login, register

CLIENT_ID = "test-client.apps.googleusercontent.com"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.fixture
def google(settings, monkeypatch):
    settings.google_client_id = CLIENT_ID
    monkeypatch.setattr(google_auth, "_signing_key", lambda token, url: KEY.public_key())


def token(key=KEY, alg: str = "RS256", **over) -> str:
    claims = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT_ID,
        "sub": "google-1",
        "email": "Hoc.Sinh@Gmail.com",
        "email_verified": True,
        "exp": int(time.time()) + 600,
    }
    claims.update(over)
    return jwt.encode({k: v for k, v in claims.items() if v is not None}, key, algorithm=alg)


def post(client: TestClient, credential: str):
    return client.post("/api/auth/google", json={"credential": credential})


def test_chua_cau_hinh_thi_tat(client: TestClient):
    assert client.get("/api/auth/google/config").json() == {"clientId": None}
    assert post(client, "x").status_code == 503


def test_tao_tai_khoan_moi_roi_dang_nhap_lai_dung_tai_khoan(client: TestClient, google):
    assert client.get("/api/auth/google/config").json() == {"clientId": CLIENT_ID}
    first = post(client, token())
    assert first.status_code == 200, first.text
    user = first.json()["user"]
    assert user["email"] == "hoc.sinh@gmail.com" and user["emailVerified"] is True and user["googleLinked"] is True
    me = client.get("/api/auth/me", headers=bearer(first.json()["accessToken"]))
    assert me.status_code == 200
    # Google đổi email của tài khoản: vẫn đúng người vì tìm theo sub
    again = post(client, token(email="moi@gmail.com"))
    assert again.json()["user"]["id"] == user["id"]


@pytest.mark.parametrize(
    "bad",
    [
        {"aud": "client-khac"},
        {"iss": "https://evil.example"},
        {"exp": int(time.time()) - 10},
        {"sub": None},
        {"email": None},
        {"email_verified": False},
    ],
)
def test_token_sai_bi_tu_choi(client: TestClient, google, bad):
    r = post(client, token(**bad))
    assert r.status_code == 400, r.text


def test_iss_khong_co_https_hop_le_theo_tai_lieu(client: TestClient, google):
    assert post(client, token(iss="accounts.google.com")).status_code == 200


def test_chu_ky_khoa_khac_va_thuat_toan_khac_bi_tu_choi(client: TestClient, google):
    assert post(client, token(key=OTHER_KEY)).status_code == 400
    assert post(client, token(key="k" * 40, alg="HS256")).status_code == 400
    assert post(client, "khong-phai-jwt").status_code == 400


def test_khong_lay_duoc_khoa_google_tra_503(client: TestClient, settings, monkeypatch):
    settings.google_client_id = CLIENT_ID

    def boom(token, url):
        raise PyJWKClientConnectionError("mạng lỗi")

    monkeypatch.setattr(google_auth, "_signing_key", boom)
    assert post(client, token()).status_code == 503


def test_token_rac_khi_lay_khoa_that_tra_400(client: TestClient, settings):
    settings.google_client_id = CLIENT_ID  # không có kid nên hỏng trước khi gọi mạng
    assert post(client, "a.b.c").status_code == 400


def set_verified(client: TestClient, email: str) -> None:
    with Session(client.app.state.engine) as db:
        user = db.exec(select(User).where(User.email == email)).one()
        user.email_verified = True
        db.add(user)
        db.commit()


def test_email_da_xac_minh_duoc_lien_ket_va_giu_mat_khau(client: TestClient, google):
    old = register(client, "hoc.sinh@gmail.com", "password123")
    set_verified(client, "hoc.sinh@gmail.com")
    r = post(client, token())
    assert r.status_code == 200 and r.json()["user"]["googleLinked"] is True
    assert login(client, "hoc.sinh@gmail.com", "password123")
    assert client.get("/api/auth/me", headers=bearer(old)).status_code == 200


def test_email_chua_xac_minh_bi_thu_hoi_mat_khau_va_phien_cu(client: TestClient, google):
    """Chặn chiếm trước: kẻ khác đăng ký bằng email của nạn nhân rồi chờ nạn nhân đăng nhập Google."""
    attacker = register(client, "hoc.sinh@gmail.com", "password123")
    r = post(client, token())
    assert r.status_code == 200 and r.json()["user"]["emailVerified"] is True
    assert client.get("/api/auth/me", headers=bearer(attacker)).status_code == 401
    bad = client.post("/api/auth/login", json={"email": "hoc.sinh@gmail.com", "password": "password123"})
    assert bad.status_code == 401


def test_email_da_gan_google_khac_bi_tu_choi(client: TestClient, google):
    assert post(client, token()).status_code == 200
    r = post(client, token(sub="google-2"))
    assert r.status_code == 409

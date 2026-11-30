from tests.conftest import ADMIN_EMAIL, admin_token, bearer, register


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["dispatcher"] == "manual"
    assert body["database"] == "ok"
    assert body["worker"] == "disabled"  # dispatcher thủ công không có worker tự động


def test_health_bao_503_khi_csdl_hong(client, monkeypatch):
    engine = client.app.state.engine

    def broken():
        raise RuntimeError("SSL error: unexpected eof")

    monkeypatch.setattr(engine, "connect", broken)
    r = client.get("/api/health")
    assert r.status_code == 503
    assert r.json()["status"] == "degraded"
    assert r.json()["database"].startswith("error")


def test_register_login_me(client):
    token = register(client, "Alice@Example.com", "password123")
    r = client.get("/api/auth/me", headers=bearer(token))
    assert r.status_code == 200
    assert r.json()["email"] == "alice@example.com"
    assert r.json()["isAdmin"] is False

    r = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "password123"})
    assert r.status_code == 200
    assert r.json()["tokenType"] == "bearer"


def test_register_duplicate_and_validation(client):
    register(client, "bob@example.com")
    r = client.post("/api/auth/register", json={"email": "bob@example.com", "password": "password123"})
    assert r.status_code == 409
    r = client.post("/api/auth/register", json={"email": "not-an-email", "password": "password123"})
    assert r.status_code == 422
    r = client.post("/api/auth/register", json={"email": "c@example.com", "password": "short"})
    assert r.status_code == 422


def test_login_wrong_password_and_bad_token(client):
    register(client, "carol@example.com")
    r = client.post("/api/auth/login", json={"email": "carol@example.com", "password": "wrong-password"})
    assert r.status_code == 401
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers=bearer("abc.def.ghi")).status_code == 401


def test_admin_bootstrap_from_env(client):
    r = client.get("/api/auth/me", headers=bearer(admin_token(client)))
    assert r.status_code == 200
    assert r.json() == {**r.json(), "email": ADMIN_EMAIL, "isAdmin": True}


def test_doi_mat_khau_vo_hieu_hoa_token_cu(client):
    """Đổi mật khẩu: token cũ hết hiệu lực ngay, token mới trả về dùng được, đăng nhập bằng mật khẩu mới."""
    old_token = register(client, "doimk@example.com", "matkhaucu123")
    assert client.get("/api/auth/me", headers=bearer(old_token)).status_code == 200

    sai = client.post(
        "/api/auth/change-password",
        json={"currentPassword": "sai-mat-khau", "newPassword": "matkhaumoi456"},
        headers=bearer(old_token),
    )
    assert sai.status_code == 400
    # Gõ sai mật khẩu cũ không được làm mất phiên hiện tại.
    assert client.get("/api/auth/me", headers=bearer(old_token)).status_code == 200

    trung = client.post(
        "/api/auth/change-password",
        json={"currentPassword": "matkhaucu123", "newPassword": "matkhaucu123"},
        headers=bearer(old_token),
    )
    assert trung.status_code == 422

    r = client.post(
        "/api/auth/change-password",
        json={"currentPassword": "matkhaucu123", "newPassword": "matkhaumoi456"},
        headers=bearer(old_token),
    )
    assert r.status_code == 200, r.text
    new_token = r.json()["accessToken"]

    # Token cũ bị thu hồi, token mới dùng được
    assert client.get("/api/auth/me", headers=bearer(old_token)).status_code == 401
    assert client.get("/api/auth/me", headers=bearer(new_token)).status_code == 200

    # Mật khẩu cũ không đăng nhập được nữa
    assert client.post("/api/auth/login", json={"email": "doimk@example.com", "password": "matkhaucu123"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "doimk@example.com", "password": "matkhaumoi456"}).status_code == 200


def test_mat_khau_moi_qua_ngan_bi_tu_choi(client):
    token = register(client, "ngan@example.com", "matkhaucu123")
    r = client.post(
        "/api/auth/change-password",
        json={"currentPassword": "matkhaucu123", "newPassword": "ngan"},
        headers=bearer(token),
    )
    assert r.status_code == 422

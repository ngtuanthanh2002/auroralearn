"""Giới hạn đăng nhập sai / đăng ký (bảng core_piano_login_attempts)."""

from fastapi.testclient import TestClient

from app.main import create_app

from .conftest import register


def _client(settings, **limits) -> TestClient:
    app = create_app(settings.model_copy(update=limits), probe=lambda path: 1.0)
    return TestClient(app)


def _login(c: TestClient, email: str, password: str):
    return c.post("/api/auth/login", json={"email": email, "password": password})


def test_login_blocked_after_max_failures_per_email(settings):
    with _client(settings, login_max_failures_per_email=3, login_max_failures_per_ip=100) as c:
        register(c, "a@example.com", "password123")
        register(c, "b@example.com", "password123")
        for _ in range(3):
            assert _login(c, "a@example.com", "sai-mat-khau").status_code == 401
        r = _login(c, "a@example.com", "password123")  # đúng mật khẩu nhưng đang bị chặn
        assert r.status_code == 429
        assert int(r.headers["Retry-After"]) > 0
        # email khác không bị ảnh hưởng
        assert _login(c, "b@example.com", "password123").status_code == 200


def test_success_resets_email_failure_count(settings):
    with _client(settings, login_max_failures_per_email=3, login_max_failures_per_ip=100) as c:
        register(c, "a@example.com", "password123")
        for _ in range(2):
            assert _login(c, "a@example.com", "sai").status_code == 401
        assert _login(c, "a@example.com", "password123").status_code == 200
        for _ in range(2):
            assert _login(c, "a@example.com", "sai").status_code == 401
        assert _login(c, "a@example.com", "password123").status_code == 200


def test_login_blocked_per_ip_across_emails(settings):
    with _client(settings, login_max_failures_per_email=100, login_max_failures_per_ip=4) as c:
        register(c, "a@example.com", "password123")
        for i in range(4):
            assert _login(c, f"khong-ton-tai-{i}@example.com", "sai").status_code == 401
        assert _login(c, "a@example.com", "password123").status_code == 429


def test_register_limited_per_ip(settings):
    with _client(settings, register_max_per_ip=2) as c:
        register(c, "a@example.com", "password123")
        register(c, "b@example.com", "password123")
        r = c.post("/api/auth/register", json={"email": "c@example.com", "password": "password123"})
        assert r.status_code == 429

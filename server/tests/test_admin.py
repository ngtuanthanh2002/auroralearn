"""Trang quản trị: số liệu tổng quan, danh sách người dùng, đối soát thanh toán."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from tests.conftest import admin_token, bearer, register, song_payload

NOW = datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


# --- Quyền ----------------------------------------------------------------


def test_nguoi_thuong_khong_vao_duoc_trang_quan_tri(client: TestClient):
    token = register(client)
    for path in ("/api/admin/overview", "/api/admin/users", "/api/admin/payments"):
        assert client.get(path, headers=bearer(token)).status_code == 403, path


def test_khach_chua_dang_nhap_bi_chan(client: TestClient):
    assert client.get("/api/admin/overview").status_code == 401


# --- Tổng quan ------------------------------------------------------------


def test_tong_quan_dem_dung(client: TestClient):
    admin = admin_token(client)
    user = register(client, "hoc@example.com")
    client.post("/api/songs?rightsConfirmed=true", json=song_payload(), headers=bearer(user))
    client.post("/api/songs?isPublic=true&rightsConfirmed=true", json=song_payload(), headers=bearer(user))

    body = client.get("/api/admin/overview", headers=bearer(admin)).json()
    assert body["users"]["total"] == 2  # admin + học viên
    assert body["users"]["admins"] == 1
    assert body["songs"]["total"] == 2
    # Người dùng thường chỉ ĐỀ NGHỊ công khai: bài chờ admin duyệt, chưa vào thư viện chung
    assert body["songs"]["public"] == 0
    assert body["songs"]["pendingReview"] == 1
    assert body["songs"]["openReports"] == 0
    assert body["practice"]["sessions"] == 0
    assert body["billing"]["activeSubscriptions"] == 0
    assert body["billing"]["revenueTotal"] == 0


def test_tong_quan_bao_tinh_trang_he_thong(client: TestClient):
    body = client.get("/api/admin/overview", headers=bearer(admin_token(client))).json()
    system = body["system"]
    # Test chạy không cấu hình PayOS, không cấu hình Brevo, dispatcher thủ công.
    assert system["payosEnabled"] is False
    assert system["emailEnabled"] is False
    assert system["dispatcher"] == "manual"
    assert system["environment"] == "development"
    # Hạn mức hiện hành phải hiện ra để người vận hành biết vì sao người dùng bị chặn.
    names = [p["name"] for p in system["planLimits"]]
    assert "Free" in names and "Pay-per-song" in names
    assert all(p["limits"] for p in system["planLimits"])


def test_tong_quan_dem_truong_va_lop(client: TestClient):
    from tests.test_classes import setup_lop

    admin = admin_token(client)
    setup_lop(client)
    body = client.get("/api/admin/overview", headers=bearer(admin)).json()
    assert body["school"]["orgs"] == 1
    assert body["school"]["orgsActive"] == 1
    assert body["school"]["classes"] == 1


def test_ki_hoc_het_han_khong_tinh_la_dang_hoat_dong(client: TestClient):
    admin = admin_token(client)
    client.post(
        "/api/orgs",
        json={
            "name": "Trường cũ",
            "termStart": iso(NOW - timedelta(days=200)),
            "termEnd": iso(NOW - timedelta(days=10)),
        },
        headers=bearer(admin),
    )
    body = client.get("/api/admin/overview", headers=bearer(admin)).json()
    assert body["school"]["orgs"] == 1 and body["school"]["orgsActive"] == 0


# --- Người dùng -----------------------------------------------------------


def test_danh_sach_nguoi_dung_kem_goi(client: TestClient):
    admin = admin_token(client)
    register(client, "hoc@example.com")
    body = client.get("/api/admin/users", headers=bearer(admin)).json()
    assert body["total"] == 2
    by_email = {u["email"]: u for u in body["items"]}
    assert by_email["hoc@example.com"]["tier"] == "free"
    assert by_email["hoc@example.com"]["emailVerified"] is False
    assert by_email["hoc@example.com"]["songCount"] == 0


def test_tim_nguoi_dung_theo_email(client: TestClient):
    admin = admin_token(client)
    register(client, "nguyenvana@example.com")
    register(client, "tranthib@example.com")
    body = client.get("/api/admin/users?q=nguyenvana", headers=bearer(admin)).json()
    assert body["total"] == 1
    assert body["items"][0]["email"] == "nguyenvana@example.com"


def test_cap_goi_xong_thi_danh_sach_bao_premium(client: TestClient):
    admin = admin_token(client)
    register(client, "hoc@example.com")
    client.post(
        "/api/billing/grant",
        json={"email": "hoc@example.com", "planCode": "premium_6m"},
        headers=bearer(admin),
    )
    body = client.get("/api/admin/users?q=hoc@", headers=bearer(admin)).json()
    row = body["items"][0]
    assert row["tier"] == "premium" and row["source"] == "subscription"
    assert row["expiresAt"] is not None

    overview = client.get("/api/admin/overview", headers=bearer(admin)).json()
    assert overview["billing"]["activeSubscriptions"] == 1


def test_thanh_vien_truong_hien_dung_ten_truong(client: TestClient):
    from tests.test_classes import setup_lop

    admin = admin_token(client)
    setup_lop(client)
    body = client.get("/api/admin/users?q=gv@", headers=bearer(admin)).json()
    row = body["items"][0]
    assert row["tier"] == "education"
    assert row["orgName"] == "Đại học FPT"


def test_phan_trang_nguoi_dung(client: TestClient):
    admin = admin_token(client)
    for i in range(5):
        register(client, f"hoc{i}@example.com")
    trang1 = client.get("/api/admin/users?limit=2&offset=0", headers=bearer(admin)).json()
    trang2 = client.get("/api/admin/users?limit=2&offset=2", headers=bearer(admin)).json()
    assert trang1["total"] == trang2["total"] == 6
    assert len(trang1["items"]) == len(trang2["items"]) == 2
    assert {u["email"] for u in trang1["items"]}.isdisjoint({u["email"] for u in trang2["items"]})


# --- Thanh toán -----------------------------------------------------------


def test_danh_sach_thanh_toan_rong_khi_chua_ai_mua(client: TestClient):
    body = client.get("/api/admin/payments", headers=bearer(admin_token(client))).json()
    assert body == {"total": 0, "items": []}


def test_admin_thay_don_cua_moi_nguoi(payos_client):
    from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD, login, webhook_body

    client, _ = payos_client
    token = register(client, "mua@example.com")
    order = client.post(
        "/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(token)
    ).json()["orderCode"]

    admin = login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    body = client.get("/api/admin/payments", headers=bearer(admin)).json()
    rows = body["items"]
    assert body["total"] == 1 and len(rows) == 1
    assert rows[0]["email"] == "mua@example.com"
    assert rows[0]["status"] == "pending"

    client.post("/api/billing/payos/webhook", json=webhook_body(order, 69_000))
    rows = client.get("/api/admin/payments?status=paid", headers=bearer(admin)).json()["items"]
    assert len(rows) == 1 and rows[0]["orderCode"] == order
    assert rows[0]["reference"] == "FT123456"

    assert client.get("/api/admin/payments?status=pending", headers=bearer(admin)).json()["items"] == []

    overview = client.get("/api/admin/overview", headers=bearer(admin)).json()
    assert overview["billing"]["paidPayments"] == 1
    assert overview["billing"]["revenueTotal"] == 69_000
    assert overview["billing"]["revenueRecent"] == 69_000


def _count_queries(client: TestClient, path: str, headers: dict) -> int:
    """Số câu lệnh SQL mà một request phát ra (chống hồi quy N+1)."""
    from sqlalchemy import event

    engine = client.app.state.engine  # type: ignore[attr-defined]
    seen: list[str] = []

    def before(conn, cursor, statement, parameters, context, executemany):  # noqa: ANN001
        seen.append(statement)

    event.listen(engine, "before_cursor_execute", before)
    try:
        assert client.get(path, headers=headers).status_code == 200
    finally:
        event.remove(engine, "before_cursor_execute", before)
    return len(seen)


def test_trang_quan_tri_khong_truy_van_theo_tung_dong(client: TestClient):
    """Số truy vấn phải KHÔNG tăng theo số người dùng.

    Trước 2026-09-20 mỗi dòng tốn 4 lượt đi về CSDL (quyền + đếm bài + đếm buổi tập); đo trên production
    `GET /admin/users` mất 4,4 giây với 19 người và `GET /admin/overview` 1,8 giây.
    """
    from sqlmodel import Session

    from app.auth import hash_password
    from app.models import User

    def them_nguoi_dung(prefix: str, so_luong: int) -> None:
        # Tạo thẳng trong CSDL: đăng ký qua API bị chặn theo IP sau vài lần.
        with Session(client.app.state.engine) as session:  # type: ignore[attr-defined]
            for i in range(so_luong):
                session.add(User(email=f"{prefix}{i}@example.com", password_hash=hash_password("matkhau123")))
            session.commit()

    admin = bearer(admin_token(client))
    them_nguoi_dung("n1_", 12)
    nhieu = _count_queries(client, "/api/admin/users?limit=50", admin)

    them_nguoi_dung("n2_", 12)
    nhieu_hon = _count_queries(client, "/api/admin/users?limit=50", admin)
    assert nhieu_hon == nhieu, f"số truy vấn tăng theo số dòng: {nhieu} -> {nhieu_hon}"
    assert nhieu <= 10, f"danh sách người dùng dùng {nhieu} truy vấn, nhiều hơn mức mong đợi"

    assert _count_queries(client, "/api/admin/overview", admin) <= 4

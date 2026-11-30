"""Gói cước, hạn mức và thanh toán PayOS.

PayOS được thay bằng máy chủ giả (httpx.MockTransport) ký đúng thuật toán trong tài liệu PayOS,
nên test này kiểm tra luôn cả phần tạo chữ ký lẫn phần kiểm tra chữ ký của mình.
"""

from __future__ import annotations

from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.services import billing, payos
from tests.conftest import (
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    CHECKSUM,
    admin_token,
    bearer,
    login,
    register,
    song_payload,
    webhook_body,
)

# --- Bảng giá và quyền ----------------------------------------------------


def test_bang_gia_dung_gia_khach_chot(client: TestClient):
    plans = client.get("/api/billing/plans").json()
    by_code = {p["code"]: p for p in plans}
    assert by_code["premium_1m"]["price"] == 69_000
    assert by_code["premium_6m"]["price"] == 379_000
    assert by_code["premium_12m"]["price"] == 719_000
    assert by_code["education_monthly"]["price"] == 1_390_000
    # Gói trường không bán trực tiếp trên web
    assert by_code["education_monthly"]["purchasable"] is False
    assert by_code["free"]["purchasable"] is False
    assert by_code["song_pack_1m"]["price"] == 29_000
    # Ba gói Premium cùng một danh sách quyền lợi, khác nhau ở giới hạn (số khách chốt 2026-11-19)
    feats = {tuple(by_code[c]["features"]) for c in ("premium_1m", "premium_6m", "premium_12m")}
    assert len(feats) == 1
    assert (by_code["premium_1m"]["uploads"], by_code["premium_1m"]["chat"]) == (15, 100)
    assert (by_code["premium_6m"]["uploads"], by_code["premium_6m"]["chat"]) == (100, 650)
    assert (by_code["premium_12m"]["uploads"], by_code["premium_12m"]["chat"]) == (250, 1300)
    assert any("1.300 lượt hỏi" in x for x in by_code["premium_12m"]["limits"])
    assert any("10 lượt hỏi" in x for x in by_code["free"]["limits"])
    assert by_code["song_pack_1m"]["uploads"] == 2
    assert any("50 lượt tải bài" in x for x in by_code["education_monthly"]["limits"])


def test_nguoi_dung_moi_la_goi_free(client: TestClient):
    token = register(client)
    body = client.get("/api/billing/me", headers=bearer(token)).json()
    assert body["entitlement"]["tier"] == "free"
    assert body["entitlement"]["source"] == "free"
    assert body["entitlement"]["limits"]["canTeach"] is False
    assert body["subscription"] is None
    assert body["usage"]["songCount"] == 0


def test_chua_cau_hinh_payos_thi_bang_gia_bao_chua_mua_duoc(client: TestClient):
    """Web dựa vào cờ này để hiện "sắp mở" thay vì để người dùng bấm mua rồi gặp lỗi kỹ thuật."""
    plans = client.get("/api/billing/plans").json()
    assert all(p["purchasable"] is False for p in plans)


def test_cau_hinh_payos_roi_thi_goi_tra_phi_mua_duoc(payos_client):
    client, _ = payos_client
    plans = client.get("/api/billing/plans").json()
    by_code = {p["code"]: p for p in plans}
    assert by_code["premium_1m"]["purchasable"] is True
    assert by_code["education_monthly"]["purchasable"] is False


def test_chua_cau_hinh_payos_thi_bao_503(client: TestClient):
    token = register(client)
    r = client.post("/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(token))
    assert r.status_code == 503
    assert "PAYOS_CLIENT_ID" in r.json()["detail"]


def test_khong_mua_duoc_goi_khong_ban_truc_tiep(client: TestClient):
    token = register(client)
    for code in ("education_monthly", "free", "khong-ton-tai"):
        r = client.post("/api/billing/checkout", json={"planCode": code}, headers=bearer(token))
        assert r.status_code == 422, code


# --- Cộng hạn gói ---------------------------------------------------------


def test_cong_thang_theo_lich():
    # 31/1 + 1 tháng = 28/2 (không phải 2/3 như cách cộng 30 ngày)
    assert billing.add_months(datetime(2026, 1, 31), 1) == datetime(2026, 2, 28)
    assert billing.add_months(datetime(2026, 1, 15), 12) == datetime(2027, 1, 15)
    assert billing.add_months(datetime(2026, 11, 30), 6) == datetime(2027, 5, 30)


# --- Luồng thanh toán -----------------------------------------------------


def test_tao_link_thanh_toan_va_webhook_kich_hoat_goi(payos_client):
    client, fake = payos_client
    token = register(client)
    r = client.post("/api/billing/checkout", json={"planCode": "premium_6m"}, headers=bearer(token))
    assert r.status_code == 201, r.text
    payment = r.json()
    assert payment["status"] == "pending"
    assert payment["amount"] == 379_000
    assert payment["checkoutUrl"].startswith("https://pay.test/")
    # URL quay về lấy từ WEB_BASE_URL
    sent = fake.requests[-1]
    assert sent["returnUrl"] == "https://web.test/billing/result"
    assert sent["cancelUrl"] == "https://web.test/billing/result"
    assert len(sent["description"]) <= 9

    order = payment["orderCode"]
    r = client.post("/api/billing/payos/webhook", json=webhook_body(order, 379_000))
    assert r.status_code == 200 and r.json() == {"success": True}

    body = client.get("/api/billing/me", headers=bearer(token)).json()
    assert body["entitlement"]["tier"] == "premium"
    assert body["entitlement"]["source"] == "subscription"
    assert body["subscription"]["planCode"] == "premium_6m"
    assert client.get(f"/api/billing/payments/{order}", headers=bearer(token)).json()["status"] == "paid"


def test_webhook_goi_lai_khong_cong_don_han(payos_client):
    client, fake = payos_client
    token = register(client)
    order = client.post(
        "/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(token)
    ).json()["orderCode"]
    body = webhook_body(order, 69_000)
    client.post("/api/billing/payos/webhook", json=body)
    first = client.get("/api/billing/me", headers=bearer(token)).json()["subscription"]["expiresAt"]
    client.post("/api/billing/payos/webhook", json=body)  # PayOS gửi lại gói tin cũ
    second = client.get("/api/billing/me", headers=bearer(token)).json()["subscription"]["expiresAt"]
    assert first == second


def test_webhook_sai_chu_ky_bi_tu_choi(payos_client):
    client, _ = payos_client
    token = register(client)
    order = client.post(
        "/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(token)
    ).json()["orderCode"]
    r = client.post("/api/billing/payos/webhook", json=webhook_body(order, 69_000, checksum="khoa-khac"))
    assert r.status_code == 400
    assert client.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]["tier"] == "free"


def test_webhook_sai_so_tien_khong_kich_hoat_goi(payos_client):
    client, _ = payos_client
    token = register(client)
    order = client.post(
        "/api/billing/checkout", json={"planCode": "premium_12m"}, headers=bearer(token)
    ).json()["orderCode"]
    # Kẻ gian trả 1000 đồng cho gói 719.000
    r = client.post("/api/billing/payos/webhook", json=webhook_body(order, 1_000))
    assert r.status_code == 200
    assert client.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]["tier"] == "free"
    assert client.get(f"/api/billing/payments/{order}", headers=bearer(token)).json()["status"] == "failed"


def test_webhook_don_la_van_tra_200(payos_client):
    """PayOS gọi thử URL webhook bằng mã đơn không có thật khi đăng ký."""
    client, _ = payos_client
    r = client.post("/api/billing/payos/webhook", json=webhook_body(999_999_999, 2_000))
    assert r.status_code == 200 and r.json() == {"success": True}


def test_tra_cuu_don_tu_dong_dong_bo_voi_payos(payos_client):
    """Webhook trượt: người dùng quay về trang kết quả, server tự hỏi lại PayOS."""
    client, fake = payos_client
    token = register(client)
    order = client.post(
        "/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(token)
    ).json()["orderCode"]
    fake.mark_paid(order)
    r = client.get(f"/api/billing/payments/{order}", headers=bearer(token))
    assert r.json()["status"] == "paid"
    assert client.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]["tier"] == "premium"


def test_huy_don(payos_client):
    client, _ = payos_client
    token = register(client)
    order = client.post(
        "/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(token)
    ).json()["orderCode"]
    assert client.post(f"/api/billing/payments/{order}/cancel", headers=bearer(token)).json()["status"] == "cancelled"
    assert client.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]["tier"] == "free"


def test_khong_xem_duoc_don_cua_nguoi_khac(payos_client):
    client, _ = payos_client
    mine = register(client, "a@example.com")
    order = client.post(
        "/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(mine)
    ).json()["orderCode"]
    other = register(client, "b@example.com")
    assert client.get(f"/api/billing/payments/{order}", headers=bearer(other)).status_code == 404


def test_admin_cap_goi_bang_tay(client: TestClient):
    register(client, "hoc@example.com")
    token = admin_token(client)
    r = client.post(
        "/api/billing/grant", json={"email": "hoc@example.com", "planCode": "premium_12m"}, headers=bearer(token)
    )
    assert r.status_code == 200, r.text
    assert r.json()["subscription"]["source"] == "manual"
    student = login(client, "hoc@example.com", "password123")
    assert client.get("/api/billing/me", headers=bearer(student)).json()["entitlement"]["tier"] == "premium"


def test_chi_admin_duoc_cap_goi(client: TestClient):
    token = register(client)
    r = client.post(
        "/api/billing/grant", json={"email": ADMIN_EMAIL, "planCode": "premium_1m"}, headers=bearer(token)
    )
    assert r.status_code == 403


# --- Hạn mức --------------------------------------------------------------


def test_het_han_muc_so_bai_thi_bao_402(make_client, settings, monkeypatch):
    """Trần chống lạm dụng số bài (không phải hạn mức của gói)."""
    app = create_app(settings.model_copy(update={"max_songs_per_user": 1}), probe=lambda p: 1.0)
    with TestClient(app) as client:
        token = register(client)
        assert client.post("/api/songs?rightsConfirmed=true", json=song_payload(), headers=bearer(token)).status_code == 201
        r = client.post("/api/songs?rightsConfirmed=true", json=song_payload(), headers=bearer(token))
        assert r.status_code == 402
        assert "giới hạn" in r.json()["detail"]


def test_admin_khong_bi_gioi_han(make_client, settings):
    app = create_app(settings.model_copy(update={"max_songs_per_user": 1}), probe=lambda p: 1.0)
    with TestClient(app) as client:
        token = admin_token(client)
        for _ in range(2):
            assert client.post("/api/songs?rightsConfirmed=true", json=song_payload(), headers=bearer(token)).status_code == 201


def test_goi_free_khong_phan_tich_bang_ai(make_client, settings, tmp_path):
    app = create_app(settings.model_copy(update={"free_audio_jobs": 0}), probe=lambda p: 1.0)
    with TestClient(app) as client:
        token = register(client)
        audio = tmp_path / "a.mp3"
        audio.write_bytes(b"\x00" * 64)
        with audio.open("rb") as fh:
            r = client.post(
                "/api/songs/analyze",
                files={"file": ("a.mp3", fh, "audio/mpeg")},
                data={"rightsConfirmed": "true"},
                headers=bearer(token),
            )
        assert r.status_code == 402
        assert "MIDI" in r.json()["detail"]  # gợi ý đường thay thế không tốn hạn mức


# --- Chữ ký ---------------------------------------------------------------


def test_chu_ky_yeu_cau_dung_thu_tu_truong():
    payload = {
        "orderCode": 7,
        "amount": 2000,
        "description": "AURORA",
        "returnUrl": "https://r",
        "cancelUrl": "https://c",
    }
    # Chuỗi ký theo tài liệu PayOS: đúng 5 trường, sắp theo chữ cái.
    expected_source = "amount=2000&cancelUrl=https://c&description=AURORA&orderCode=7&returnUrl=https://r"
    import hashlib
    import hmac

    expected = hmac.new(CHECKSUM.encode(), expected_source.encode(), hashlib.sha256).hexdigest()
    assert payos.sign_payment_request(payload, CHECKSUM) == expected


def test_chuoi_ky_object_xu_ly_null_bool_va_mang():
    assert payos.object_to_query_string({"b": None, "a": True, "c": [{"z": 1, "y": 2}], "d": False}) == (
        'a=true&b=&c=[{"y":2,"z":1}]&d=false'
    )


def test_chuoi_ky_object_coi_chuoi_null_undefined_la_rong():
    # Giống SDK chính thức payos-lib-python: chuỗi "null"/"undefined" ký như giá trị rỗng.
    assert payos.object_to_query_string({"a": "null", "b": "undefined", "c": 0, "d": "x"}) == "a=&b=&c=0&d=x"


def test_verify_webhook_tra_ve_data_khi_dung_chu_ky():
    data = {"orderCode": 1, "amount": 1000, "extra": None}
    body = {"data": data, "signature": payos.sign_object(data, CHECKSUM)}
    assert payos.verify_webhook(body, CHECKSUM) == data
    with pytest.raises(payos.PayOSError):
        payos.verify_webhook({"data": data, "signature": "sai"}, CHECKSUM)
    with pytest.raises(payos.PayOSError):
        payos.verify_webhook({"signature": "x"}, CHECKSUM)


# --- Kích hoạt gói đồng thời (2026-09-21) -----------------------------------


def test_hai_request_cung_kich_hoat_mot_don_chi_cong_mot_lan(payos_client, mailbox):
    """Webhook và trang kết quả cùng thấy đơn "pending" (object cũ trong bộ nhớ) rồi cùng kích hoạt.

    Trước khi sửa: gói 1 tháng thành 2 tháng và gửi 2 biên nhận. Dựng lại đúng thứ tự đó bằng hai phiên CSDL riêng,
    cả hai nạp đơn TRƯỚC khi phiên nào commit.
    """
    from types import SimpleNamespace

    from sqlmodel import Session, select

    from app.models import Payment, Subscription
    from app.routers.billing import _apply_paid

    client, _ = payos_client
    token = register(client)
    order = client.post("/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(token)).json()["orderCode"]
    engine = client.app.state.engine
    request = SimpleNamespace(app=client.app)
    data = webhook_body(order, 69_000)["data"]
    before = len(mailbox.sent)

    with Session(engine) as a, Session(engine) as b:
        pa = a.exec(select(Payment).where(Payment.order_code == order)).one()
        pb = b.exec(select(Payment).where(Payment.order_code == order)).one()
        assert pa.status == pb.status == "pending"
        _apply_paid(a, pa, request, data)
        a.commit()
        _apply_paid(b, pb, request, data)  # object pb vẫn ghi "pending" trong bộ nhớ
        b.commit()
        assert pb.status == "paid"

    with Session(engine) as s:
        sub = s.exec(select(Subscription)).one()
        pay = s.exec(select(Payment).where(Payment.order_code == order)).one()
    assert billing.add_months(pay.paid_at, 1) == sub.expires_at  # đúng 1 tháng, không phải 2
    receipts = [m for m in mailbox.sent[before:] if "payment" in m.tags]
    assert len(receipts) == 1


def test_tra_cuu_don_chua_du_tien_thi_chua_kich_hoat(payos_client):
    client, fake = payos_client
    token = register(client)
    order = client.post("/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(token)).json()["orderCode"]
    fake.mark_paid(order, amount_paid=1_000)
    assert client.get(f"/api/billing/payments/{order}", headers=bearer(token)).json()["status"] == "pending"
    assert client.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]["tier"] == "free"


def test_webhook_chi_tin_phan_da_ky(payos_client):
    """`success: true` ở ngoài phần ký không đủ để kích hoạt: phải là `data.code == "00"`."""
    client, _ = payos_client
    token = register(client)
    order = client.post("/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(token)).json()["orderCode"]
    body = webhook_body(order, 69_000, code="01", desc="loi")
    assert body["success"] is True
    assert client.post("/api/billing/payos/webhook", json=body).status_code == 200
    assert client.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]["tier"] == "free"


def test_don_da_tra_khong_bi_goi_tin_sau_doi_thanh_failed(payos_client):
    client, _ = payos_client
    token = register(client)
    order = client.post("/api/billing/checkout", json={"planCode": "premium_1m"}, headers=bearer(token)).json()["orderCode"]
    client.post("/api/billing/payos/webhook", json=webhook_body(order, 69_000))
    client.post("/api/billing/payos/webhook", json=webhook_body(order, 1_000))
    assert client.get(f"/api/billing/payments/{order}", headers=bearer(token)).json()["status"] == "paid"


def test_han_muc_kiem_lai_ngay_truoc_khi_ghi_job(settings, tmp_path):
    """Request song song dùng hết lượt TRONG LÚC file đang tải lên: phải bị chặn ở lần kiểm cuối, không tạo job.

    Dựng lại bằng cách để bước đo độ dài audio (chạy sau khi nhận file) chèn một job khác của cùng người.
    """
    from sqlmodel import Session, select

    from app.models import Job, User

    holder: dict = {}

    def probe(path):  # noqa: ANN001
        with Session(holder["app"].state.engine) as s:
            uid = s.exec(select(User.id).where(User.email == "song-song@example.com")).one()
            s.add(Job(owner_id=uid, title="request khác", input_key="jobs/x/input.mp3", input_ext="mp3", dispatcher="manual"))
            s.commit()
        return 1.0

    app = create_app(settings.model_copy(update={"free_audio_jobs": 1}), probe=probe)
    holder["app"] = app
    with TestClient(app) as client:
        token = register(client, "song-song@example.com")
        audio = tmp_path / "a.mp3"
        audio.write_bytes(b"\x00" * 64)
        with audio.open("rb") as fh:
            r = client.post(
                "/api/songs/analyze",
                files={"file": ("a.mp3", fh, "audio/mpeg")},
                data={"rightsConfirmed": "true"},
                headers=bearer(token),
            )
        assert r.status_code == 402, r.text
        with Session(app.state.engine) as s:
            jobs = s.exec(select(Job)).all()
        assert [j.title for j in jobs] == ["request khác"]  # không có job thứ hai vượt hạn mức
        root = app.state.storage.local_path("jobs")
        leftovers = list(root.rglob("input*")) if root.exists() else []
        assert leftovers == []  # file vừa tải lên bị xóa khi bị chặn


def test_order_code_la_bigint_tren_postgres():
    # Mã đơn là mốc thời gian mili giây (13 chữ số), vượt INTEGER 32 bit. SQLite không phân biệt nên các test khác
    # không bắt được; production trả 500 ở mọi lần tạo đơn cho tới 2026-10-04. Kiểm bằng DDL dựng cho Postgres.
    from sqlalchemy.dialects import postgresql
    from sqlalchemy.schema import CreateTable

    from app.models import Payment

    assert payos.new_order_code() > 2**31 - 1
    ddl = str(CreateTable(Payment.__table__).compile(dialect=postgresql.dialect()))  # type: ignore[attr-defined]
    assert "order_code BIGINT NOT NULL" in ddl

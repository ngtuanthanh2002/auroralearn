"""Gửi email: quên mật khẩu, xác minh email, biên nhận thanh toán, báo bài mới, mời vào trường.

Hộp thư trong test là `LogSender` (fixture `mailbox`): không gọi mạng, giữ lại mọi thư đã gửi.
Riêng phần gọi Brevo thật được kiểm bằng httpx.MockTransport ở cuối file.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services.email import BrevoSender, EmailError, EmailMessage, EmailQueue, LogSender, Sender
from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD, admin_token, bearer, login, register, webhook_body

TOKEN_RE = re.compile(r"token=([A-Za-z0-9_-]+)")


def token_from(text: str) -> str:
    m = TOKEN_RE.search(text)
    assert m, f"không thấy token trong thư: {text[:300]}"
    return m.group(1)


def only_mail(mailbox: LogSender, tag: str) -> EmailMessage:
    found = [m for m in mailbox.sent if tag in m.tags]
    assert len(found) == 1, f"mong đợi đúng 1 thư {tag}, có {len(found)}"
    return found[0]


# --- Xác minh email --------------------------------------------------------


def test_dang_ky_thi_gui_thu_xac_minh(client: TestClient, mailbox: LogSender):
    register(client, "moi@example.com")
    mail = only_mail(mailbox, "verify")
    assert mail.to_email == "moi@example.com"
    assert "Xác minh email" in mail.subject
    assert "https://web.test/verify-email?token=" in mail.text


def test_bam_lien_ket_thi_email_duoc_xac_minh(client: TestClient, mailbox: LogSender):
    token = register(client, "moi@example.com")
    assert client.get("/api/auth/me", headers=bearer(token)).json()["emailVerified"] is False
    raw = token_from(only_mail(mailbox, "verify").text)
    r = client.post("/api/auth/verify-email", json={"token": raw})
    assert r.status_code == 200 and r.json()["email"] == "moi@example.com"
    assert client.get("/api/auth/me", headers=bearer(token)).json()["emailVerified"] is True


def test_token_xac_minh_dung_mot_lan(client: TestClient, mailbox: LogSender):
    register(client, "moi@example.com")
    raw = token_from(only_mail(mailbox, "verify").text)
    assert client.post("/api/auth/verify-email", json={"token": raw}).status_code == 200
    r = client.post("/api/auth/verify-email", json={"token": raw})
    assert r.status_code == 400 and "đã dùng" in r.json()["detail"]


def test_token_xac_minh_sai_bi_tu_choi(client: TestClient):
    assert client.post("/api/auth/verify-email", json={"token": "khong-co-that"}).status_code == 400


def test_gui_lai_thu_xac_minh(client: TestClient, mailbox: LogSender):
    token = register(client, "moi@example.com")
    mailbox.sent.clear()
    r = client.post("/api/auth/send-verification", headers=bearer(token))
    assert r.status_code == 202
    assert len(mailbox.sent) == 1
    # Token cũ bị vô hiệu hóa khi phát token mới
    raw_moi = token_from(mailbox.sent[0].text)
    assert client.post("/api/auth/verify-email", json={"token": raw_moi}).status_code == 200


def test_da_xac_minh_thi_khong_gui_them(client: TestClient, mailbox: LogSender):
    token = register(client, "moi@example.com")
    raw = token_from(only_mail(mailbox, "verify").text)
    client.post("/api/auth/verify-email", json={"token": raw})
    mailbox.sent.clear()
    r = client.post("/api/auth/send-verification", headers=bearer(token))
    assert r.status_code == 202 and mailbox.sent == []


def test_tai_khoan_admin_tao_san_khong_can_xac_minh(client: TestClient):
    token = admin_token(client)
    assert client.get("/api/auth/me", headers=bearer(token)).json()["emailVerified"] is True


# --- Quên mật khẩu ---------------------------------------------------------


def test_quen_mat_khau_gui_thu_va_doi_duoc_mat_khau(client: TestClient, mailbox: LogSender):
    register(client, "quen@example.com", "matkhaucu123")
    mailbox.sent.clear()

    r = client.post("/api/auth/forgot-password", json={"email": "quen@example.com"})
    assert r.status_code == 202
    mail = only_mail(mailbox, "reset")
    assert mail.to_email == "quen@example.com"
    raw = token_from(mail.text)

    r = client.post("/api/auth/reset-password", json={"token": raw, "newPassword": "matkhaumoi456"})
    assert r.status_code == 200
    assert r.json()["user"]["emailVerified"] is True  # đọc được hộp thư = đã xác minh

    assert client.post("/api/auth/login", json={"email": "quen@example.com", "password": "matkhaucu123"}).status_code == 401
    assert login(client, "quen@example.com", "matkhaumoi456")


def test_dat_lai_mat_khau_lam_het_hieu_luc_token_cu(client: TestClient, mailbox: LogSender):
    token_cu = register(client, "quen@example.com", "matkhaucu123")
    client.post("/api/auth/forgot-password", json={"email": "quen@example.com"})
    raw = token_from(only_mail(mailbox, "reset").text)
    client.post("/api/auth/reset-password", json={"token": raw, "newPassword": "matkhaumoi456"})
    r = client.get("/api/auth/me", headers=bearer(token_cu))
    assert r.status_code == 401


def test_email_khong_ton_tai_van_tra_loi_giong_het(client: TestClient, mailbox: LogSender):
    """Không được để lộ email nào có trong hệ thống."""
    register(client, "co@example.com")
    mailbox.sent.clear()
    r1 = client.post("/api/auth/forgot-password", json={"email": "co@example.com"})
    r2 = client.post("/api/auth/forgot-password", json={"email": "khong-co@example.com"})
    assert r1.status_code == r2.status_code == 202
    assert r1.json() == r2.json()
    assert [m.to_email for m in mailbox.sent] == ["co@example.com"]


def test_token_dat_lai_dung_mot_lan(client: TestClient, mailbox: LogSender):
    register(client, "quen@example.com")
    client.post("/api/auth/forgot-password", json={"email": "quen@example.com"})
    raw = token_from(only_mail(mailbox, "reset").text)
    assert client.post("/api/auth/reset-password", json={"token": raw, "newPassword": "matkhau111"}).status_code == 200
    assert client.post("/api/auth/reset-password", json={"token": raw, "newPassword": "matkhau222"}).status_code == 400


def test_yeu_cau_quen_mat_khau_lan_hai_lam_hong_lien_ket_cu(client: TestClient, mailbox: LogSender):
    register(client, "quen@example.com")
    client.post("/api/auth/forgot-password", json={"email": "quen@example.com"})
    raw_cu = token_from([m for m in mailbox.sent if "reset" in m.tags][0].text)
    mailbox.sent.clear()
    client.post("/api/auth/forgot-password", json={"email": "quen@example.com"})
    raw_moi = token_from(only_mail(mailbox, "reset").text)
    assert raw_cu != raw_moi
    assert client.post("/api/auth/reset-password", json={"token": raw_cu, "newPassword": "matkhau111"}).status_code == 400
    assert client.post("/api/auth/reset-password", json={"token": raw_moi, "newPassword": "matkhau111"}).status_code == 200


def test_chan_yeu_cau_quen_mat_khau_qua_nhieu(make_client, settings):
    app = create_app(settings.model_copy(update={"forgot_max_per_ip": 2}), email_sender=LogSender())
    with TestClient(app) as client:
        register(client, "quen@example.com")
        for _ in range(2):
            assert client.post("/api/auth/forgot-password", json={"email": "quen@example.com"}).status_code == 202
        r = client.post("/api/auth/forgot-password", json={"email": "quen@example.com"})
        assert r.status_code == 429 and "Retry-After" in r.headers


# --- Thư nghiệp vụ ---------------------------------------------------------


def test_them_thanh_vien_truong_thi_gui_thu_moi(client: TestClient, mailbox: LogSender):
    admin = admin_token(client)
    register(client, "gv@example.com")
    now = datetime.now(timezone.utc)
    org = client.post(
        "/api/orgs",
        json={
            "name": "Đại học FPT",
            "seatLimit": 0,
            "termStart": now.isoformat(),
            "termEnd": (now + timedelta(days=90)).isoformat(),
        },
        headers=bearer(admin),
    ).json()
    mailbox.sent.clear()
    client.post(
        f"/api/orgs/{org['id']}/members",
        json={"email": "gv@example.com", "role": "teacher"},
        headers=bearer(admin),
    )
    mail = only_mail(mailbox, "org-invite")
    assert mail.to_email == "gv@example.com"
    assert "Đại học FPT" in mail.subject
    assert "Giáo viên" in mail.text


def test_giao_bai_thi_bao_cho_tung_hoc_sinh(client: TestClient, mailbox: LogSender):
    from tests.test_classes import make_song, setup_lop

    _, teacher, _, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher, "Bài luyện tuần 1")
    mailbox.sent.clear()
    client.post(
        f"/api/classes/{room['id']}/assignments",
        json={"songId": song_id, "title": "Tuần 1"},
        headers=bearer(teacher),
    )
    mails = [m for m in mailbox.sent if "assignment" in m.tags]
    assert sorted(m.to_email for m in mails) == ["hs1@example.com", "hs2@example.com"]
    assert "Tuần 1" in mails[0].subject
    assert "Bài luyện tuần 1" in mails[0].text


def test_thanh_toan_xong_thi_gui_bien_nhan(payos_client, mailbox: LogSender):
    client, _ = payos_client
    token = register(client, "mua@example.com")
    order = client.post(
        "/api/billing/checkout", json={"planCode": "premium_6m"}, headers=bearer(token)
    ).json()["orderCode"]
    mailbox.sent.clear()
    client.post("/api/billing/payos/webhook", json=webhook_body(order, 379_000))
    mail = only_mail(mailbox, "payment")
    assert mail.to_email == "mua@example.com"
    assert str(order) in mail.subject
    assert "379.000 đ" in mail.text
    assert "không tự động trừ tiền" in mail.text


# --- Tầng gửi thư ----------------------------------------------------------


def brevo_settings(**extra) -> Settings:
    fields = {
        "brevo_api_key": "khoa-test",
        "brevo_sender_email": "nguoigui@example.com",
        "brevo_sender_name": "Play Aurora",
        **extra,
    }
    return Settings(_env_file=None, **fields)


def test_brevo_gui_dung_dia_chi_header_va_than_thu():
    ghi: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        ghi["url"] = str(request.url)
        ghi["api_key"] = request.headers.get("api-key")
        ghi["json"] = __import__("json").loads(request.content)
        return httpx.Response(201, json={"messageId": "<abc@brevo>"})

    sender = BrevoSender(brevo_settings(), client=httpx.Client(transport=httpx.MockTransport(handler)))
    message_id = sender.send(
        EmailMessage(to_email="ai@example.com", subject="Chào", html="<p>xin chào</p>", text="xin chào", tags=["t"])
    )
    assert message_id == "<abc@brevo>"
    assert ghi["url"] == "https://api.brevo.com/v3/smtp/email"
    assert ghi["api_key"] == "khoa-test"
    body = ghi["json"]
    assert body["sender"] == {"name": "Play Aurora", "email": "nguoigui@example.com"}
    assert body["to"] == [{"email": "ai@example.com"}]
    assert body["subject"] == "Chào"
    assert body["htmlContent"] == "<p>xin chào</p>"
    assert body["textContent"] == "xin chào"
    assert body["tags"] == ["t"]


def test_brevo_bao_loi_khi_http_khong_thanh_cong():
    sender = BrevoSender(
        brevo_settings(),
        client=httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(401, json={"message": "sai khóa"}))),
    )
    with pytest.raises(EmailError) as e:
        sender.send(EmailMessage(to_email="a@b.c", subject="x", html="x", text="x"))
    assert "401" in str(e.value)


def test_ten_nguoi_gui_bi_cat_theo_gioi_han_cua_brevo():
    ghi: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        ghi["json"] = __import__("json").loads(request.content)
        return httpx.Response(201, json={"messageId": "x"})

    s = brevo_settings(brevo_sender_name="T" * 100)
    sender = BrevoSender(s, client=httpx.Client(transport=httpx.MockTransport(handler)))
    sender.send(EmailMessage(to_email="a@b.c", subject="x", html="x", text="x"))
    assert len(ghi["json"]["sender"]["name"]) == 70


class FlakySender(Sender):
    """Hỏng `fail_times` lần đầu rồi mới gửi được."""

    def __init__(self, fail_times: int) -> None:
        self.fail_times = fail_times
        self.calls = 0

    def send(self, msg: EmailMessage) -> str:
        self.calls += 1
        if self.calls <= self.fail_times:
            raise EmailError("mạng lỗi")
        return "ok"


def test_hang_doi_tu_thu_lai_khi_gui_hong():
    sender = FlakySender(fail_times=2)
    settings = Settings(_env_file=None, email_worker_enabled=False, email_max_attempts=3, email_retry_delay_sec=0)
    EmailQueue(sender, settings).enqueue(EmailMessage(to_email="a@b.c", subject="x", html="x", text="x"))
    assert sender.calls == 3


def test_hang_doi_bo_cuoc_sau_so_lan_cho_phep():
    sender = FlakySender(fail_times=99)
    settings = Settings(_env_file=None, email_worker_enabled=False, email_max_attempts=2, email_retry_delay_sec=0)
    # Không được ném lỗi ra ngoài: gửi thư hỏng không làm hỏng request của người dùng.
    EmailQueue(sender, settings).enqueue(EmailMessage(to_email="a@b.c", subject="x", html="x", text="x"))
    assert sender.calls == 2


def test_chua_cau_hinh_brevo_thi_chi_ghi_log(client: TestClient, mailbox: LogSender):
    """Thiếu khóa Brevo thì đăng ký vẫn chạy bình thường (mailbox chính là LogSender)."""
    token = register(client, "moi@example.com")
    assert client.get("/api/auth/me", headers=bearer(token)).status_code == 200
    assert len(mailbox.sent) == 1


def test_noi_dung_nguoi_dung_nhap_duoc_escape_trong_thu():
    """Giáo viên đặt tên lớp / tên bài chứa thẻ HTML không được chèn link lạ vào thư gửi học sinh."""
    from app.services.email_templates import assignment_new, org_invite

    bad = '<a href="https://phish.example">Đăng nhập lại</a>'
    msg = assignment_new("hs@example.com", bad, bad, bad, None, "https://web.example/classes?a=1&b=2")
    assert "<a href=\"https://phish" not in msg.html
    assert "&lt;a href=&quot;https://phish.example&quot;&gt;" in msg.html
    # Đường dẫn trong thuộc tính href được escape đúng chuẩn HTML (trình đọc thư tự giải lại `&amp;` thành `&`).
    assert 'href="https://web.example/classes?a=1&amp;b=2"' in msg.html
    # Bản chữ thường giữ nguyên văn (không phải HTML).
    assert bad in msg.text

    invite = org_invite("gv@example.com", bad, "Giáo viên", "https://web.example/classes")
    assert "<a href=\"https://phish" not in invite.html

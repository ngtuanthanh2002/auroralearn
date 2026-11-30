"""Fixture dùng chung. Mỗi test có thư mục dữ liệu + SQLite riêng (tmp_path)."""

from __future__ import annotations

import copy
from typing import Any, Callable, Optional

import pytest
from fastapi.testclient import TestClient

import httpx
import json as _json

from app.config import Settings
from app.main import create_app
from app.services import payos
from app.services.email import LogSender

ADMIN_EMAIL = "admin@example.com"
ADMIN_PASSWORD = "admin-pass-123"


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        _env_file=None,
        data_dir=tmp_path / "data",
        jwt_secret="test-secret-" + "x" * 40,
        worker_enabled=False,
        seed_demo_songs=False,  # test nào cần bài demo thì tự bật (xem tests/test_demo_seed.py)
        admin_email=ADMIN_EMAIL,
        admin_password=ADMIN_PASSWORD,
        kaggle_username=None,
        kaggle_kernel_slug=None,
        kaggle_code_dataset=None,
        # Gửi thư ngay trong request (không luồng nền) để test đọc được kết quả ngay.
        email_worker_enabled=False,
        web_base_url="https://web.test",
        # Sản phẩm: Free 0 lượt phân tích (khách 2026-11-19). Phần lớn test kiểm luồng job chứ không kiểm hạn mức, nên
        # cho Free lượt rộng ở đây; test hạn mức (test_quotas.py, test_billing.py) tự đặt lại 0.
        free_audio_jobs=100,
    )


@pytest.fixture
def mailbox() -> LogSender:
    """Hộp thư giả: mọi thư server gửi trong test nằm ở `mailbox.sent`."""
    return LogSender()


@pytest.fixture
def make_client(settings, mailbox) -> Callable[..., TestClient]:
    clients: list[TestClient] = []

    def factory(probe: Optional[Callable] = None) -> TestClient:
        app = create_app(settings, probe=probe or (lambda path: 12.5), email_sender=mailbox)
        client = TestClient(app)
        client.__enter__()  # chạy lifespan (tạo DB, admin, storage)
        clients.append(client)
        return client

    yield factory
    for c in clients:
        c.__exit__(None, None, None)


@pytest.fixture
def client(make_client) -> TestClient:
    return make_client()


def register(client: TestClient, email: str = "user@example.com", password: str = "password123") -> str:
    r = client.post("/api/auth/register", json={"email": email, "password": password})
    assert r.status_code == 201, r.text
    return r.json()["accessToken"]


def login(client: TestClient, email: str, password: str) -> str:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["accessToken"]


def admin_token(client: TestClient) -> str:
    return login(client, ADMIN_EMAIL, ADMIN_PASSWORD)


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


BASE_SONG: dict[str, Any] = {
    "schemaVersion": 1,
    "id": "placeholder",
    "meta": {
        "title": "Bài thử",
        "artist": None,
        "source": "demo",
        "durationSec": 8.0,
        "bpm": 120.0,
        "timeSignature": [4, 4],
        "key": "C",
    },
    "beats": [i * 0.5 for i in range(16)],
    "downbeats": [0.0, 2.0, 4.0, 6.0],
    "tracks": [
        {
            "id": "rh",
            "name": "Right Hand",
            "role": "melody",
            "notes": [
                {"id": f"r{i}", "midi": m, "start": i * 0.5, "duration": 0.5, "velocity": 0.8, "hand": "right"}
                for i, m in enumerate([60, 62, 64, 65, 67, 65, 64, 62])
            ],
        },
        {
            "id": "lh",
            "name": "Left Hand",
            "role": "accompaniment",
            "notes": [
                {"id": f"l{i}", "midi": m, "start": float(i), "duration": 1.0, "velocity": 0.6, "hand": "left"}
                for i, m in enumerate([48, 48, 43, 48])
            ],
        },
    ],
    "chords": [],
    "arrangements": {"piano": {}, "guitar": []},
    "analysis": {"pipelineVersion": "test", "models": {}, "warnings": [], "edited": False},
}


def song_payload(**meta_overrides: Any) -> dict[str, Any]:
    song = copy.deepcopy(BASE_SONG)
    song["meta"].update(meta_overrides)
    return song


# --- PayOS giả, dùng chung cho test_billing / test_email / test_admin ---
# Máy chủ giả ký đúng thuật toán trong tài liệu PayOS, nên test kiểm tra luôn cả phần ký lẫn
# phần kiểm tra chữ ký của mình.

CHECKSUM = "checksum-key-cho-test"
CLIENT_ID = "client-id-test"
API_KEY = "api-key-test"


def payos_settings(base: Settings, **extra) -> Settings:
    return base.model_copy(
        update={
            "payos_client_id": CLIENT_ID,
            "payos_api_key": API_KEY,
            "payos_checksum_key": CHECKSUM,
            "web_base_url": "https://web.test",
            **extra,
        }
    )


class FakePayOS:
    """Máy chủ PayOS giả: giữ các đơn đã tạo, trả phản hồi có chữ ký hợp lệ."""

    def __init__(self) -> None:
        self.links: dict[int, dict] = {}
        self.requests: list[dict] = []

    def _envelope(self, data: dict) -> httpx.Response:
        body = {"code": "00", "desc": "success", "data": data, "signature": payos.sign_object(data, CHECKSUM)}
        return httpx.Response(200, json=body)

    def handler(self, request: httpx.Request) -> httpx.Response:
        assert request.headers["x-client-id"] == CLIENT_ID
        assert request.headers["x-api-key"] == API_KEY
        path = request.url.path
        if request.method == "POST" and path == "/v2/payment-requests":
            payload = _json.loads(request.content)
            self.requests.append(payload)
            # Máy chủ thật kiểm tra chữ ký của yêu cầu: làm y hệt để bắt lỗi ký sai.
            assert payload["signature"] == payos.sign_payment_request(payload, CHECKSUM)
            order = int(payload["orderCode"])
            data = {
                "bin": "970422",
                "accountNumber": "0123456789",
                "amount": payload["amount"],
                "description": payload["description"],
                "orderCode": order,
                "currency": "VND",
                "paymentLinkId": f"link-{order}",
                "status": "PENDING",
                "checkoutUrl": f"https://pay.test/{order}",
                "qrCode": "qr",
            }
            self.links[order] = data
            return self._envelope(data)
        if request.method == "GET" and path.startswith("/v2/payment-requests/"):
            # Hình dạng như kiểu PaymentLink của SDK chính thức (payos-lib-python, types/v2/payment_requests).
            order = int(path.rsplit("/", 1)[-1])
            link = self.links[order]
            paid = link["status"] == "PAID"
            return self._envelope(
                {
                    "id": link["paymentLinkId"],
                    "orderCode": order,
                    "amount": link["amount"],
                    "amountPaid": link.get("amountPaid", link["amount"] if paid else 0),
                    "amountRemaining": 0 if paid else link["amount"],
                    "status": link["status"],
                    "createdAt": "2026-09-17T10:00:00+07:00",
                    "transactions": [],
                }
            )
        if request.method == "POST" and path.endswith("/cancel"):
            order = int(path.split("/")[-2])
            self.links[order] = {**self.links[order], "status": "CANCELLED"}
            return self._envelope(self.links[order])
        if request.method == "POST" and path == "/confirm-webhook":
            return httpx.Response(200, json={"code": "00", "desc": "success", "data": {"webhookUrl": "ok"}})
        raise AssertionError(f"Đường dẫn không mong đợi: {request.method} {path}")

    def mark_paid(self, order: int, amount_paid: Optional[int] = None) -> None:
        link = self.links[order]
        self.links[order] = {**link, "status": "PAID", "amountPaid": link["amount"] if amount_paid is None else amount_paid}


@pytest.fixture
def payos_client(settings, mailbox, monkeypatch):
    """TestClient có PayOS giả (và hộp thư giả). Trả về (client, fake)."""
    fake = FakePayOS()
    configured = payos_settings(settings)

    def make_client(s):
        return payos.PayOSClient(
            configured, client=httpx.Client(transport=httpx.MockTransport(fake.handler))
        )

    monkeypatch.setattr(payos, "make_client", make_client)
    app = create_app(configured, probe=lambda path: 12.5, email_sender=mailbox)
    client = TestClient(app)
    client.__enter__()
    try:
        yield client, fake
    finally:
        client.__exit__(None, None, None)


def webhook_body(order_code: int, amount: int, checksum: str = CHECKSUM, **extra) -> dict:
    data = {
        "orderCode": order_code,
        "amount": amount,
        "description": "AURORA",
        "accountNumber": "0123456789",
        "reference": "FT123456",
        "transactionDateTime": "2026-09-17 10:00:00",
        "currency": "VND",
        "paymentLinkId": f"link-{order_code}",
        "code": "00",
        "desc": "success",
        "counterAccountBankId": None,
        "counterAccountBankName": None,
        "counterAccountName": None,
        "counterAccountNumber": None,
        "virtualAccountName": None,
        "virtualAccountNumber": None,
        **extra,
    }
    return {"code": "00", "desc": "success", "success": True, "data": data, "signature": payos.sign_object(data, checksum)}

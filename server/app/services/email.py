"""Gửi email qua Brevo, chạy ở LUỒNG NỀN.

Vì sao có hàng đợi: gọi Brevo mất vài trăm mili giây tới vài giây. Nếu gửi ngay trong request thì
người dùng bấm "Đăng ký" phải ngồi chờ Brevo trả lời, và Brevo lỗi thì hỏng luôn việc đăng ký.
Ở đây request chỉ bỏ thư vào hàng đợi rồi trả về ngay; một luồng nền lấy ra gửi và tự thử lại.

API đã verify từ tài liệu chính thức (developers.brevo.com/reference/sendtransacemail, đọc 2026-09-17):
- POST https://api.brevo.com/v3/smtp/email
- Header: `api-key: <khóa>` và `Content-Type: application/json`
- Thân: `{"sender": {"name","email"}, "to": [{"email","name"}], "subject", "htmlContent", "textContent"}`
- Thành công: 201 kèm `{"messageId": "..."}`; lỗi thường gặp 400/401/403/422/429.

Chưa cấu hình khóa thì dùng `LogSender`: chỉ ghi log, mọi tính năng khác vẫn chạy bình thường.
"""

from __future__ import annotations

import logging
import queue
import threading
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Optional

import httpx

from app.config import Settings

logger = logging.getLogger("pianoai.email")

# Brevo giới hạn tên người gửi 70 ký tự (tài liệu API).
SENDER_NAME_MAX = 70


class EmailError(Exception):
    """Không gửi được thư."""


@dataclass(frozen=True)
class EmailMessage:
    to_email: str
    subject: str
    html: str
    text: str
    to_name: Optional[str] = None
    tags: list[str] = field(default_factory=list)


class Sender(ABC):
    @abstractmethod
    def send(self, msg: EmailMessage) -> str:
        """Gửi và trả về messageId. Ném EmailError nếu hỏng."""


class LogSender(Sender):
    """Dùng khi chưa cấu hình Brevo (và trong test): không gọi mạng, chỉ ghi lại."""

    def __init__(self) -> None:
        self.sent: list[EmailMessage] = []

    def send(self, msg: EmailMessage) -> str:
        self.sent.append(msg)
        logger.info("Email (chưa cấu hình Brevo, chỉ ghi log): tới=%s tiêu đề=%s", msg.to_email, msg.subject)
        return "log-only"


class BrevoSender(Sender):
    def __init__(self, settings: Settings, client: Optional[httpx.Client] = None) -> None:
        self._url = f"{settings.brevo_base_url.rstrip('/')}/v3/smtp/email"
        self._timeout = settings.email_timeout_sec
        self._client = client
        self._headers = {
            "api-key": settings.brevo_api_key or "",
            "Content-Type": "application/json",
            "accept": "application/json",
        }
        self._sender = {
            "name": (settings.brevo_sender_name or "")[:SENDER_NAME_MAX],
            "email": settings.brevo_sender_email or "",
        }

    def send(self, msg: EmailMessage) -> str:
        to: dict[str, str] = {"email": msg.to_email}
        if msg.to_name:
            to["name"] = msg.to_name
        payload: dict = {
            "sender": self._sender,
            "to": [to],
            "subject": msg.subject,
            "htmlContent": msg.html,
            "textContent": msg.text,
        }
        if msg.tags:
            payload["tags"] = msg.tags
        try:
            if self._client is not None:
                res = self._client.post(self._url, json=payload, headers=self._headers)
            else:
                with httpx.Client(timeout=self._timeout) as client:
                    res = client.post(self._url, json=payload, headers=self._headers)
        except httpx.HTTPError as e:
            raise EmailError(f"Không gọi được Brevo: {e}") from e
        if res.status_code not in (200, 201, 202):
            raise EmailError(f"Brevo trả về HTTP {res.status_code}: {res.text[:300]}")
        try:
            body = res.json()
        except ValueError:
            return ""
        return str(body.get("messageId", "")) if isinstance(body, dict) else ""


class EmailQueue:
    """Hàng đợi trong tiến trình + một luồng gửi.

    Chấp nhận mất thư khi tiến trình tắt đột ngột: thư ở đây đều là loại gửi lại được (người dùng
    bấm "gửi lại liên kết"), không đáng để thêm một hệ hàng đợi ngoài. Nếu sau này cần bảo đảm
    gửi đủ thì thay lớp này bằng hàng đợi lưu trong cơ sở dữ liệu.
    """

    def __init__(self, sender: Sender, settings: Settings) -> None:
        self._sender = sender
        self._settings = settings
        self._queue: queue.Queue[Optional[EmailMessage]] = queue.Queue(maxsize=settings.email_queue_max)
        self._thread: Optional[threading.Thread] = None
        self._stop = threading.Event()
        # Bật luồng nền hay gửi thẳng trong request. Test tắt luồng nền để kết quả xác định.
        self._async = settings.email_worker_enabled

    @property
    def sender(self) -> Sender:
        return self._sender

    def start(self) -> None:
        if not self._async or self._thread is not None:
            return
        self._thread = threading.Thread(target=self._run, name="pianoai-email", daemon=True)
        self._thread.start()

    def stop(self, timeout: float = 5.0) -> None:
        if self._thread is None:
            return
        self._stop.set()
        try:
            self._queue.put_nowait(None)  # đánh thức luồng đang chờ
        except queue.Full:
            pass
        self._thread.join(timeout=timeout)
        self._thread = None

    def enqueue(self, msg: EmailMessage) -> bool:
        """Trả về False nếu hàng đợi đầy (thư bị bỏ, có ghi log). Không bao giờ ném lỗi ra request."""
        if not self._async:
            self._send_with_retry(msg)
            return True
        try:
            self._queue.put_nowait(msg)
            return True
        except queue.Full:
            logger.error("Hàng đợi email đầy, bỏ thư tới %s (%s)", msg.to_email, msg.subject)
            return False

    def _run(self) -> None:
        while not self._stop.is_set():
            try:
                msg = self._queue.get(timeout=0.5)
            except queue.Empty:
                continue
            if msg is None:
                break
            try:
                self._send_with_retry(msg)
            finally:
                self._queue.task_done()

    def _send_with_retry(self, msg: EmailMessage) -> None:
        attempts = max(1, self._settings.email_max_attempts)
        for attempt in range(1, attempts + 1):
            try:
                message_id = self._sender.send(msg)
                logger.info("Đã gửi email tới %s (%s) messageId=%s", msg.to_email, msg.subject, message_id)
                return
            except EmailError as e:
                if attempt >= attempts:
                    logger.error("Bỏ cuộc sau %d lần gửi email tới %s: %s", attempt, msg.to_email, e)
                    return
                logger.warning("Lần %d gửi email tới %s hỏng: %s", attempt, msg.to_email, e)
                # Chờ giữa hai lần thử, nhưng thoát ngay nếu server đang tắt.
                if self._stop.wait(self._settings.email_retry_delay_sec * attempt):
                    return
                time.sleep(0)


def make_sender(settings: Settings) -> Sender:
    return BrevoSender(settings) if settings.email_enabled else LogSender()


def make_email_queue(settings: Settings, sender: Optional[Sender] = None) -> EmailQueue:
    return EmailQueue(sender or make_sender(settings), settings)

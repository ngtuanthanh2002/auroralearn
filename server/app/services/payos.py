"""Khách PayOS (cổng thanh toán, https://payos.vn/docs/api/).

Tự viết bằng httpx thay vì cài SDK `payos`: chỉ cần 4 endpoint, và thuật toán ký đã được đối chiếu
NGUYÊN VĂN với source SDK Python chính thức (đọc ngày 2026-09-17):
https://github.com/payOSHQ/payos-lib-python/blob/main/src/payos/_crypto/provider.py

- Base URL: `https://api-merchant.payos.vn`. Header bắt buộc: `x-client-id`, `x-api-key`.
- Ký yêu cầu tạo link (`create_signature_of_payment_request`): HMAC-SHA256 trên chuỗi
  `amount=$amount&cancelUrl=$cancelUrl&description=$description&orderCode=$orderCode&returnUrl=$returnUrl`
  (đúng 5 trường, đúng thứ tự chữ cái này).
- Ký / kiểm tra một object bất kỳ, dùng cho webhook và cho `data` trong phản hồi
  (`create_signature_from_object`): sắp khóa theo thứ tự chữ cái, nối `key=value` bằng `&`,
  KHÔNG url-encode; None thành chuỗi rỗng; bool thành "true"/"false"; list thì JSON hóa
  (các dict bên trong được sắp khóa, dấu phân cách gọn `,` và `:`).
  Bản dùng `encodeURI` trong tài liệu là dành cho API chi tiền (payouts), không dùng ở đây.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from typing import Any, Optional

import httpx

from app.config import Settings

# Mã PayOS trả về khi gọi thành công.
SUCCESS_CODE = "00"


class PayOSError(Exception):
    """Lỗi khi gọi PayOS hoặc khi chữ ký không khớp."""


class PayOSNotConfigured(PayOSError):
    """Chưa có PAYOS_CLIENT_ID / PAYOS_API_KEY / PAYOS_CHECKSUM_KEY trong server/.env."""


def _value_to_str(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if value is None:
        return ""
    return str(value)


def _sort_dict(obj: dict[str, Any]) -> dict[str, Any]:
    return {k: obj[k] for k in sorted(obj.keys())}


def object_to_query_string(obj: dict[str, Any]) -> str:
    parts = []
    for key in sorted(obj.keys()):
        value = obj[key]
        if isinstance(value, list):
            items = [_sort_dict(item) if isinstance(item, dict) else item for item in value]
            text = json.dumps(items, separators=(",", ":"), ensure_ascii=False)
        elif value is None or value in ("undefined", "null"):
            # SDK chính thức (`convert_object_to_query_string`) coi hai chuỗi này là rỗng khi ký.
            text = ""
        else:
            text = _value_to_str(value)
        parts.append(f"{key}={text}")
    return "&".join(parts)


def sign_object(data: dict[str, Any], checksum_key: str) -> str:
    """Chữ ký của một object (webhook, `data` trong phản hồi)."""
    query = object_to_query_string(data)
    return hmac.new(checksum_key.encode("utf-8"), query.encode("utf-8"), hashlib.sha256).hexdigest()


PAYMENT_REQUEST_SIGNED_FIELDS = ("amount", "cancelUrl", "description", "orderCode", "returnUrl")


def sign_payment_request(payload: dict[str, Any], checksum_key: str) -> str:
    """Chữ ký của yêu cầu tạo link thanh toán (chỉ 5 trường, theo thứ tự cố định)."""
    missing = [f for f in PAYMENT_REQUEST_SIGNED_FIELDS if f not in payload]
    if missing:
        raise PayOSError(f"Thiếu trường để ký: {', '.join(missing)}")
    data = "&".join(f"{f}={_value_to_str(payload[f])}" for f in PAYMENT_REQUEST_SIGNED_FIELDS)
    return hmac.new(checksum_key.encode("utf-8"), data.encode("utf-8"), hashlib.sha256).hexdigest()


def verify_webhook(body: dict[str, Any], checksum_key: str) -> dict[str, Any]:
    """Kiểm tra chữ ký webhook, trả về `data` nếu hợp lệ. Ném PayOSError nếu không."""
    data = body.get("data")
    signature = body.get("signature")
    if not isinstance(data, dict) or not signature:
        raise PayOSError("Webhook thiếu data hoặc signature")
    expected = sign_object(data, checksum_key)
    if not hmac.compare_digest(expected, str(signature)):
        raise PayOSError("Chữ ký webhook không khớp")
    return data


def new_order_code() -> int:
    """Mã đơn PayOS: số nguyên dương, duy nhất trên mỗi kênh thanh toán.

    Dùng mốc thời gian mili giây (13 chữ số): luôn tăng, nhỏ hơn giới hạn số nguyên an toàn của
    JavaScript nên hiển thị ở web không bị làm tròn. Trùng mã (2 đơn trong cùng mili giây) bị chặn
    bằng ràng buộc duy nhất của cột và người gọi thử lại.
    """
    return int(time.time() * 1000)


@dataclass
class PaymentLink:
    order_code: int
    checkout_url: str
    payment_link_id: str
    amount: int
    status: str
    raw: dict[str, Any]


class PayOSClient:
    def __init__(self, settings: Settings, client: Optional[httpx.Client] = None) -> None:
        if not settings.payos_enabled:
            raise PayOSNotConfigured(
                "Chưa cấu hình PayOS. Đặt PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY trong server/.env."
            )
        self._settings = settings
        self._base_url = settings.payos_base_url.rstrip("/")
        self._checksum_key = settings.payos_checksum_key or ""
        self._client = client
        self._headers = {
            "x-client-id": settings.payos_client_id or "",
            "x-api-key": settings.payos_api_key or "",
            "Content-Type": "application/json",
        }

    def _request(self, method: str, path: str, payload: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        url = f"{self._base_url}{path}"
        try:
            if self._client is not None:
                response = self._client.request(method, url, json=payload, headers=self._headers)
            else:
                with httpx.Client(timeout=self._settings.payos_timeout_sec) as client:
                    response = client.request(method, url, json=payload, headers=self._headers)
        except httpx.HTTPError as e:
            raise PayOSError(f"Không gọi được PayOS: {e}") from e
        try:
            body = response.json()
        except ValueError as e:
            raise PayOSError(f"PayOS trả về nội dung không phải JSON (HTTP {response.status_code})") from e
        if not isinstance(body, dict):
            raise PayOSError("PayOS trả về nội dung không đúng định dạng")
        code = str(body.get("code", ""))
        if code != SUCCESS_CODE:
            raise PayOSError(f"PayOS báo lỗi {code}: {body.get('desc') or 'không rõ'}")
        return body

    def _checked_data(self, body: dict[str, Any]) -> dict[str, Any]:
        """Lấy `data` sau khi kiểm tra chữ ký phản hồi (nếu PayOS có gửi kèm)."""
        data = body.get("data")
        if not isinstance(data, dict):
            raise PayOSError("PayOS không trả về dữ liệu")
        signature = body.get("signature")
        if signature:
            expected = sign_object(data, self._checksum_key)
            if not hmac.compare_digest(expected, str(signature)):
                raise PayOSError("Chữ ký phản hồi của PayOS không khớp")
        return data

    def create_payment_link(
        self,
        *,
        order_code: int,
        amount: int,
        description: str,
        return_url: str,
        cancel_url: str,
        buyer_email: Optional[str] = None,
        expired_at: Optional[int] = None,
    ) -> PaymentLink:
        payload: dict[str, Any] = {
            "orderCode": order_code,
            "amount": amount,
            "description": description,
            "returnUrl": return_url,
            "cancelUrl": cancel_url,
        }
        payload["signature"] = sign_payment_request(payload, self._checksum_key)
        # Trường không nằm trong chữ ký, thêm SAU khi ký.
        if buyer_email:
            payload["buyerEmail"] = buyer_email
        if expired_at:
            payload["expiredAt"] = expired_at
        data = self._checked_data(self._request("POST", "/v2/payment-requests", payload))
        return PaymentLink(
            order_code=int(data.get("orderCode", order_code)),
            checkout_url=str(data.get("checkoutUrl", "")),
            payment_link_id=str(data.get("paymentLinkId", "")),
            amount=int(data.get("amount", amount)),
            status=str(data.get("status", "PENDING")),
            raw=data,
        )

    def get_payment_link(self, order_code: int) -> dict[str, Any]:
        return self._checked_data(self._request("GET", f"/v2/payment-requests/{order_code}"))

    def cancel_payment_link(self, order_code: int, reason: Optional[str] = None) -> dict[str, Any]:
        payload = {"cancellationReason": reason} if reason else None
        return self._checked_data(self._request("POST", f"/v2/payment-requests/{order_code}/cancel", payload))

    def confirm_webhook(self, webhook_url: str) -> dict[str, Any]:
        """Đăng ký URL nhận webhook. PayOS gọi thử URL này ngay, phải trả HTTP 200."""
        body = self._request("POST", "/confirm-webhook", {"webhookUrl": webhook_url})
        data = body.get("data")
        return data if isinstance(data, dict) else {}


def make_client(settings: Settings) -> PayOSClient:
    return PayOSClient(settings)

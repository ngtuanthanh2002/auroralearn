"""Máy chủ PayOS GIẢ để chạy thử luồng thanh toán trên máy dev, KHÔNG dùng ở production.

Vì sao cần: PayOS thật đòi tài khoản đã xác thực và tiền thật, nên không thể bấm thử trong lúc phát
triển. Máy chủ này nói đúng giao thức trong tài liệu PayOS (ký HMAC bằng checksum key, cùng hình dạng
phản hồi), dựng lại đủ 3 endpoint mà `server/app/services/payos.py` gọi, cộng thêm một trang giả lập
màn hình trả tiền để bấm trong trình duyệt.

Chạy:
    server/.venv/Scripts/python.exe tools/b2b-eval/fake_payos.py --port 8099 \
        --checksum <khoa> --api http://localhost:8010

Rồi cấu hình server thật: PAYOS_BASE_URL=http://localhost:8099 và ba khóa PayOS bất kỳ (khớp checksum).
"""

from __future__ import annotations

import argparse
import json
import sys
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlparse

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "server"))

from app.services.payos import sign_object, sign_payment_request  # noqa: E402

LINKS: dict[int, dict] = {}
CONFIG = {"checksum": "", "api": "", "port": 8099}

PAY_PAGE = """<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>PayOS gia lap</title>
<style>body{{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem}}
button{{font-size:1rem;padding:.7rem 1.2rem;border-radius:.6rem;border:0;cursor:pointer}}
.pay{{background:#0e186f;color:#fff}} .cancel{{background:#eee;margin-left:.5rem}}</style></head>
<body>
<h1>Trang thanh toan gia lap</h1>
<p>Day KHONG phai PayOS that. Don hang <b>{order}</b>, so tien <b>{amount}</b> dong.</p>
<form method="post" action="/simulate/{order}/pay"><button class="pay" id="pay">Da chuyen khoan</button></form>
<form method="post" action="/simulate/{order}/cancel"><button class="cancel" id="cancel">Huy</button></form>
</body></html>
"""


def envelope(data: dict) -> bytes:
    body = {"code": "00", "desc": "success", "data": data, "signature": sign_object(data, CONFIG["checksum"])}
    return json.dumps(body).encode()


def send_webhook(order: int) -> None:
    """Gửi webhook về server thật, giống PayOS khi ngân hàng báo có tiền."""
    link = LINKS[order]
    data = {
        "orderCode": order,
        "amount": link["amount"],
        "description": link["description"],
        "accountNumber": "0123456789",
        "reference": f"FT{order}",
        "transactionDateTime": "2026-09-17 12:00:00",
        "currency": "VND",
        "paymentLinkId": link["paymentLinkId"],
        "code": "00",
        "desc": "success",
        "counterAccountBankId": None,
        "counterAccountBankName": None,
        "counterAccountName": None,
        "counterAccountNumber": None,
        "virtualAccountName": None,
        "virtualAccountNumber": None,
    }
    payload = {
        "code": "00",
        "desc": "success",
        "success": True,
        "data": data,
        "signature": sign_object(data, CONFIG["checksum"]),
    }
    req = urllib.request.Request(
        f"{CONFIG['api']}/api/billing/payos/webhook",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        print(f"[fake-payos] webhook don {order} -> HTTP {r.status}", flush=True)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # bớt ồn
        print(f"[fake-payos] {fmt % args}", flush=True)

    def _json(self, status: int, body: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _html(self, body: str) -> None:
        raw = body.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _redirect(self, url: str) -> None:
        self.send_response(303)
        self.send_header("Location", url)
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        if path.startswith("/pay/"):
            order = int(path.split("/")[-1])
            link = LINKS.get(order)
            if link is None:
                self._html("<p>Khong tim thay don</p>")
                return
            self._html(PAY_PAGE.format(order=order, amount=link["amount"]))
            return
        if path.startswith("/v2/payment-requests/"):
            order = int(path.rstrip("/").split("/")[-1])
            link = LINKS.get(order)
            if link is None:
                self._json(404, b'{"code":"404","desc":"not found"}')
                return
            self._json(200, envelope(link))
            return
        self._json(404, b'{"code":"404","desc":"not found"}')

    def do_POST(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""

        if path == "/v2/payment-requests":
            payload = json.loads(raw)
            expected = sign_payment_request(payload, CONFIG["checksum"])
            if payload.get("signature") != expected:
                self._json(200, json.dumps({"code": "20", "desc": "sai chu ky"}).encode())
                return
            order = int(payload["orderCode"])
            LINKS[order] = {
                "bin": "970422",
                "accountNumber": "0123456789",
                "amount": int(payload["amount"]),
                "description": payload["description"],
                "orderCode": order,
                "currency": "VND",
                "paymentLinkId": f"fake-link-{order}",
                "status": "PENDING",
                "checkoutUrl": f"http://localhost:{CONFIG['port']}/pay/{order}",
                "qrCode": "fake-qr",
                "returnUrl": payload["returnUrl"],
                "cancelUrl": payload["cancelUrl"],
            }
            # returnUrl/cancelUrl không thuộc phản hồi của PayOS thật: giữ riêng để trang giả lập dùng.
            data = {k: v for k, v in LINKS[order].items() if k not in ("returnUrl", "cancelUrl")}
            self._json(200, envelope(data))
            return

        if path.endswith("/cancel") and path.startswith("/v2/payment-requests/"):
            order = int(path.split("/")[-2])
            LINKS[order]["status"] = "CANCELLED"
            data = {k: v for k, v in LINKS[order].items() if k not in ("returnUrl", "cancelUrl")}
            self._json(200, envelope(data))
            return

        if path.startswith("/simulate/"):
            parts = path.strip("/").split("/")
            order, action = int(parts[1]), parts[2]
            link = LINKS.get(order)
            if link is None:
                self._html("<p>Khong tim thay don</p>")
                return
            if action == "pay":
                link["status"] = "PAID"
                send_webhook(order)
                self._redirect(f"{link['returnUrl']}?code=00&id={link['paymentLinkId']}&cancel=false&status=PAID&orderCode={order}")
                return
            link["status"] = "CANCELLED"
            self._redirect(f"{link['cancelUrl']}?code=00&id={link['paymentLinkId']}&cancel=true&status=CANCELLED&orderCode={order}")
            return

        self._json(404, b'{"code":"404","desc":"not found"}')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8099)
    ap.add_argument("--checksum", required=True)
    ap.add_argument("--api", default="http://localhost:8010")
    args = ap.parse_args()
    CONFIG.update(checksum=args.checksum, api=args.api.rstrip("/"), port=args.port)
    server = HTTPServer(("127.0.0.1", args.port), Handler)
    print(f"[fake-payos] nghe tai http://localhost:{args.port}, webhook ve {CONFIG['api']}", flush=True)
    threading.Thread(target=server.serve_forever, daemon=False).start()


if __name__ == "__main__":
    main()

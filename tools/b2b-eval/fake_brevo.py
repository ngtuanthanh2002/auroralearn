"""Máy chủ Brevo GIẢ để chạy thử luồng email trên máy dev, KHÔNG dùng ở production.

Vì sao cần: thư thật đi tới hộp thư thật, kịch bản tự động không đọc được, và tài khoản Brevo của
khách có giới hạn IP. Máy chủ này nhận đúng lời gọi mà `server/app/services/email.py` gửi đi
(POST /v3/smtp/email, header `api-key`) rồi giữ lại nội dung để kịch bản test đọc.

Thêm hai đường dẫn không có ở Brevo thật, chỉ để test:
- GET /_mails            : toàn bộ thư đã nhận
- GET /_last?to=<email>  : thư mới nhất gửi tới địa chỉ đó

Chạy:
    server/.venv/Scripts/python.exe tools/b2b-eval/fake_brevo.py --port 8098
Rồi cấu hình server thật: BREVO_BASE_URL=http://localhost:8098 kèm BREVO_API_KEY, BREVO_SENDER_EMAIL.
"""

from __future__ import annotations

import argparse
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

MAILS: list[dict] = []
LOCK = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(f"[fake-brevo] {fmt % args}", flush=True)

    def _json(self, status: int, payload: dict | list) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self) -> None:  # noqa: N802
        if urlparse(self.path).path != "/v3/smtp/email":
            self._json(404, {"message": "not found"})
            return
        if not self.headers.get("api-key"):
            self._json(401, {"message": "thieu api-key", "code": "unauthorized"})
            return
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length) or b"{}")
        with LOCK:
            MAILS.append(body)
        to = ", ".join(t.get("email", "") for t in body.get("to", []))
        print(f"[fake-brevo] nhan thu toi {to}: {body.get('subject')}", flush=True)
        self._json(201, {"messageId": f"<fake-{len(MAILS)}@brevo>"})

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == "/_mails":
            with LOCK:
                self._json(200, MAILS)
            return
        if parsed.path == "/_last":
            want = (parse_qs(parsed.query).get("to") or [""])[0].lower()
            with LOCK:
                for mail in reversed(MAILS):
                    if any(t.get("email", "").lower() == want for t in mail.get("to", [])):
                        self._json(200, mail)
                        return
            self._json(404, {"message": "chua co thu nao toi dia chi nay"})
            return
        self._json(404, {"message": "not found"})


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8098)
    args = ap.parse_args()
    server = HTTPServer(("127.0.0.1", args.port), Handler)
    print(f"[fake-brevo] nghe tai http://localhost:{args.port}", flush=True)
    threading.Thread(target=server.serve_forever, daemon=False).start()


if __name__ == "__main__":
    main()

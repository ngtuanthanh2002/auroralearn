"""Google giả cho E2E đăng nhập: phát JWKS và ký ID token bằng khóa RSA sinh lúc chạy.

Chạy bằng venv server: `server/.venv/Scripts/python tools/b2b-eval/fake_google.py 9911 <client_id>`
- GET /certs: khóa công khai (đặt GOOGLE_JWKS_URL=http://localhost:9911/certs cho API).
- GET /token?email=...&sub=...: ID token hợp lệ.
"""

import json
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm

PORT, CLIENT_ID = int(sys.argv[1]), sys.argv[2]
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
JWK = {**json.loads(RSAAlgorithm.to_jwk(KEY.public_key())), "kid": "fake-1", "use": "sig", "alg": "RS256"}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/certs":
            body = json.dumps({"keys": [JWK]})
        else:
            q = parse_qs(url.query)
            claims = {
                "iss": "https://accounts.google.com",
                "aud": CLIENT_ID,
                "sub": q["sub"][0],
                "email": q["email"][0],
                "email_verified": True,
                "exp": int(time.time()) + 600,
            }
            body = jwt.encode(claims, KEY, algorithm="RS256", headers={"kid": "fake-1"})
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body.encode())

    def log_message(self, *args):
        pass


HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

"""Chạy lệnh trên VPS qua SSH, hoặc tải file lên.

Mật khẩu root lấy theo thứ tự: biến môi trường `VPS_PASS`, rồi file `.secrets/vps.env` ở gốc repo
(thư mục `.secrets/` đã được gitignore, KHÔNG BAO GIỜ commit).

Dùng:
  python tools/deploy/vps.py "docker ps"
  python tools/deploy/vps.py --put <duong-dan-local> <duong-dan-tren-vps>

Nhắc: VPS này DÙNG CHUNG với dự án khác (Caddy, MariaDB, Redis, app Node, container flightbooking).
Chỉ đụng vào `/opt/pianoai` và container `pianoai-api`.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import paramiko

HOST, USER = "14.225.253.36", "root"
SECRETS = Path(__file__).resolve().parents[2] / ".secrets" / "vps.env"
# Khóa máy chủ SSH đã tin (trong .secrets/, không vào git). Lần kết nối đầu tiên ghi lại khóa; từ đó khóa khác đi là
# TỪ CHỐI kết nối, không gửi mật khẩu root. Trước 2026-09-21 dùng AutoAddPolicy: bất kỳ máy nào chặn được đường
# truyền (Wi-Fi công cộng, DNS/route bị chiếm) đều nhận được mật khẩu root của VPS dùng chung.
KNOWN_HOSTS = SECRETS.parent / "vps_known_hosts"


def password() -> str:
    pw = os.environ.get("VPS_PASS")
    if pw:
        return pw
    if SECRETS.is_file():
        for line in SECRETS.read_text(encoding="utf-8").splitlines():
            key, _, value = line.partition("=")
            if key.strip() == "VPS_PASS":
                return value.strip()
    raise SystemExit(f"Chưa có mật khẩu: đặt biến VPS_PASS hoặc ghi vào {SECRETS}")


def client() -> paramiko.SSHClient:
    c = paramiko.SSHClient()
    first_time = not KNOWN_HOSTS.is_file()
    if first_time:
        c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    else:
        c.load_host_keys(str(KNOWN_HOSTS))
        c.set_missing_host_key_policy(paramiko.RejectPolicy())
    c.connect(HOST, 22, USER, password(), timeout=20, allow_agent=False, look_for_keys=False)
    if first_time:
        KNOWN_HOSTS.parent.mkdir(parents=True, exist_ok=True)
        c.save_host_keys(str(KNOWN_HOSTS))
        key = c.get_transport().get_remote_server_key()
        print(f"Đã ghi khóa máy chủ {key.get_name()} {key.fingerprint} vào {KNOWN_HOSTS}", file=sys.stderr)
    return c


def main() -> int:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    c = client()
    try:
        if sys.argv[1] == "--put":
            sftp = c.open_sftp()
            sftp.put(sys.argv[2], sys.argv[3])
            sftp.close()
            print("đã tải lên", sys.argv[3])
            return 0
        _, out, err = c.exec_command(sys.argv[1], timeout=1800, get_pty=False)
        for line in iter(out.readline, ""):
            sys.stdout.buffer.write(line.encode("utf-8", "replace"))
        e = err.read().decode("utf-8", "replace")
        if e:
            sys.stdout.write("[stderr] " + e)
        code = out.channel.recv_exit_status()
        print(f"[exit {code}]")
        return code
    finally:
        c.close()


if __name__ == "__main__":
    raise SystemExit(main())

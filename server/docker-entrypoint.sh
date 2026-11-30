#!/bin/sh
set -e

# Production: tạo/cập nhật bảng core_piano_* bằng Alembic trước khi chạy API.
if [ "${AUTO_CREATE_TABLES:-true}" = "false" ]; then
  alembic upgrade head
fi

# Đúng 1 worker: JobWorker chạy trong tiến trình, nhiều worker sẽ xử lý job trùng.
# Cổng chỉ publish ra 127.0.0.1 trên host (docker-compose.yml) nên tin header proxy từ mọi nguồn là an toàn.
exec uvicorn app.main:app --host 0.0.0.0 --port 8010 --workers 1 --proxy-headers --forwarded-allow-ips "*"

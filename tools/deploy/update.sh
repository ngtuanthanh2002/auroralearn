#!/bin/sh
# Chạy TRÊN VPS: cập nhật code API (giữ nguyên server/.env) rồi build lại container.
#
# Build chạy TÁCH KHỎI PHIÊN SSH (setsid + nohup) vì mạng VPS tải gói rất chậm: đã gặp thật ngày
# 2026-09-17, tải phụ thuộc ở khoảng 68 kB/s nên build mất hơn nửa tiếng, phiên SSH đứt giữa chừng
# và tiến trình build bị treo, phải giết đi làm lại. Script này trả về ngay, build tiếp tục chạy.
#
# Mã nguồn được giải nén vào THƯ MỤC MỚI rồi mới đổi tên (từ 2026-09-21). Trước đây giải nén đè lên thư mục cũ nên
# file đã xóa hay đổi tên trong repo vẫn nằm lại trên VPS; một migration đổi tên sẽ thành hai "head" và container
# không khởi động được. Bí mật (server/.env và các bản sao lưu .env.bak*) được chép sang thư mục mới.
#
# Quay lại bản trước:  rm -rf /opt/pianoai && mv /opt/pianoai.prev /opt/pianoai && cd /opt/pianoai/server #                      && docker compose up -d --build
#
# Theo dõi:  tail -f /tmp/pianoai-build.log
# Kiểm tra:  sh /tmp/pianoai-check.sh   (hoặc curl http://127.0.0.1:8010/api/health)
set -eu
NEW=/opt/pianoai.new
rm -rf "$NEW"
mkdir -p "$NEW"
tar -xzf /tmp/pianoai-src.tar.gz -C "$NEW"
for f in /opt/pianoai/server/.env /opt/pianoai/server/.env.bak*; do
  if [ -e "$f" ]; then cp -p "$f" "$NEW/server/"; fi
done
if [ ! -f "$NEW/server/.env" ]; then
  echo "LOI: khong thay server/.env de chep sang ban moi, dung lai" >&2
  exit 1
fi
rm -rf /opt/pianoai.prev
mv /opt/pianoai /opt/pianoai.prev
mv "$NEW" /opt/pianoai
cd /opt/pianoai/server
rm -f /tmp/pianoai-build.log
setsid nohup docker compose up -d --build > /tmp/pianoai-build.log 2>&1 < /dev/null &
echo "Da khoi dong build nen. Theo doi: tail -f /tmp/pianoai-build.log"

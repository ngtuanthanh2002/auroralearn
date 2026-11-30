#!/bin/sh
# Kiểm tra nhanh API production sau khi deploy. Chạy TỪ MÁY DEV (cần curl và python).
#
#   sh tools/deploy/check-production.sh [URL_API] [URL_WEB]
#
# Chỉ gọi các endpoint không thay đổi dữ liệu, trừ một lần "quên mật khẩu" với email không tồn tại
# (endpoint đó cố ý luôn trả 202 nên không lộ gì, và không gửi thư vì không có tài khoản nào khớp).
set -u

API="${1:-https://api.auroralearn.id.vn}"
WEB="${2:-https://auroralearn.id.vn}"

echo "API: $API"
echo "WEB: $WEB"
echo

printf 'health                : '
curl -s -m 20 "$API/api/health" || echo "KHONG GOI DUOC"
echo

printf 'so endpoint           : '
curl -s -m 20 "$API/openapi.json" | python -c "
import sys, json
try:
    paths = json.load(sys.stdin).get('paths', {})
    total = sum(len(v) for v in paths.values())
    moi = [p for p in sorted(paths) if any(k in p for k in ('/billing', '/orgs', '/classes', 'forgot-password', 'verify-email'))]
    print(f'{total} (moi: {len(moi)})')
    if total <= 23:
        print('  CANH BAO: van dang la ban cu, chua deploy xong')
except Exception as e:
    print('khong doc duoc openapi:', e)
"

printf 'bang gia              : '
curl -s -m 20 "$API/api/billing/plans" | python -c "
import sys, json
try:
    plans = {p['code']: p for p in json.load(sys.stdin)}
    gia = {c: plans[c]['price'] for c in ('premium_1m', 'premium_6m', 'premium_12m', 'education_term') if c in plans}
    mua = [c for c, p in plans.items() if p.get('purchasable')]
    print(gia, '| mua duoc:', mua or 'khong co (chua bat PayOS)')
except Exception as e:
    print('LOI:', e)
"

printf 'quen mat khau (202)   : '
curl -s -m 20 -o /dev/null -w '%{http_code}\n' -X POST \
  -H 'Content-Type: application/json' \
  -d '{"email":"khong-ton-tai-de-kiem-tra@aurora.local"}' \
  "$API/api/auth/forgot-password"

printf 'CORS cho web          : '
curl -s -m 20 -o /dev/null -D - -X OPTIONS \
  -H "Origin: $WEB" \
  -H 'Access-Control-Request-Method: POST' \
  "$API/api/auth/login" 2>/dev/null | grep -i 'access-control-allow-origin' || echo 'KHONG THAY header CORS'

echo
echo 'Cac trang web:'
for p in / /pricing /classes /teach /login /forgot-password; do
  printf '  %-18s ' "$p"
  curl -s -m 20 -o /dev/null -w '%{http_code}\n' "$WEB$p"
done

echo
echo 'Con lai phai kiem tra bang tay (can dang nhap):'
echo '  - dang nhap admin01@aurora.local'
echo '  - mo /admin/orgs tao thu mot truong roi xoa thanh vien thu'
echo '  - dang ky mot tai khoan bang email that va xem thu xac minh co toi khong'

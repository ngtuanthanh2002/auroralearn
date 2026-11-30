"use client";

import { CircleAlert, CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/api/auth";
import { formatDate, formatDong, getPayment, listPlans, PAYMENT_STATUS_LABEL, type Payment } from "@/lib/api/billing";
import { ApiError } from "@/lib/api/client";

/**
 * Trang PayOS đưa người dùng về sau khi trả tiền (returnUrl và cancelUrl trỏ chung vào đây).
 * PayOS gắn sẵn `orderCode`, `status`, `cancel` vào địa chỉ.
 *
 * Webhook của PayOS mới là nguồn chính thức, nhưng nó có thể về chậm hơn người dùng, nên trang này
 * hỏi lại máy chủ vài lần (máy chủ tự đối chiếu với PayOS) thay vì tin vào tham số trên địa chỉ.
 *
 * Component này chỉ chạy ở trình duyệt (BillingResultLoader dùng ssr: false) nên đọc được
 * `window.location` ngay khi dựng state.
 */
const POLL_MS = 2000;
const MAX_POLLS = 8;

export default function BillingResultClient() {
  const { user } = useAuth();
  const [query] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    const raw = q.get("orderCode");
    return {
      orderCode: raw !== null && /^\d+$/.test(raw) ? Number(raw) : null,
      cancelled: q.get("cancel") === "true" || q.get("status") === "CANCELLED",
    };
  });
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(query.orderCode !== null);
  const pollsRef = useRef(0);
  // Tên gói hiển thị ("Premium 1 tháng") thay cho mã gói; lỗi thì để mã gói.
  const [planNames, setPlanNames] = useState<Record<string, string>>({});

  useEffect(() => {
    listPlans()
      .then((plans) => setPlanNames(Object.fromEntries(plans.map((p) => [p.code, p.name]))))
      .catch(() => {});
  }, []);

  const load = useCallback(async (code: number) => {
    try {
      const p = await getPayment(code);
      setPayment(p);
      setError(null);
      return p.status;
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : String(e));
      return "error" as const;
    }
  }, []);

  useEffect(() => {
    const code = query.orderCode;
    if (code === null || !user) return;
    let timer: number | undefined;
    let stopped = false;

    const tick = async () => {
      const status = await load(code);
      if (stopped) return;
      pollsRef.current += 1;
      // Chỉ chờ tiếp khi đơn còn treo: đã trả tiền, đã hủy hay lỗi thì dừng ngay.
      if (status === "pending" && pollsRef.current < MAX_POLLS) {
        timer = window.setTimeout(tick, POLL_MS);
      } else {
        setWaiting(false);
      }
    };
    void tick();
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [query.orderCode, user, load]);

  const status = payment?.status;
  const paid = status === "paid";
  const failed = status === "failed";
  const closed = status === "cancelled" || status === "expired";
  const noOrder = query.orderCode === null;
  const needLogin = !user && !noOrder;

  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-12">
      <div className="card p-7">
        {noOrder ? (
          <Head
            icon={<CircleAlert className="mt-0.5 size-6 shrink-0 text-amber-600" aria-hidden />}
            title="Không có mã đơn hàng"
            body="Địa chỉ này thiếu mã đơn. Mở lại từ trang bảng giá nếu bạn muốn nâng cấp."
          />
        ) : needLogin ? (
          <Head
            icon={<CircleAlert className="mt-0.5 size-6 shrink-0 text-amber-600" aria-hidden />}
            title="Cần đăng nhập"
            body="Đăng nhập bằng tài khoản đã đặt mua để xem trạng thái đơn này."
          />
        ) : waiting && !paid ? (
          <Head
            icon={<LoaderCircle className="mt-0.5 size-6 shrink-0 animate-spin text-brand" aria-hidden />}
            title="Đang kiểm tra đơn hàng"
            body="Ngân hàng có thể mất vài giây để báo về. Bạn không cần tải lại trang."
          />
        ) : paid ? (
          <Head
            icon={<CircleCheck className="mt-0.5 size-6 shrink-0 text-mint-ink" aria-hidden />}
            title="Thanh toán thành công"
            body="Gói của bạn đã được kích hoạt ngay."
          />
        ) : closed || query.cancelled ? (
          <Head
            icon={<CircleX className="mt-0.5 size-6 shrink-0 text-ink-muted" aria-hidden />}
            title="Chưa thanh toán"
            body="Đơn đã hủy hoặc hết hạn. Bạn có thể tạo lại đơn mới bất cứ lúc nào, chưa bị trừ tiền."
          />
        ) : (
          <Head
            icon={<CircleAlert className="mt-0.5 size-6 shrink-0 text-amber-600" aria-hidden />}
            title="Chưa xác nhận được"
            body={
              failed
                ? "Số tiền nhận được không khớp với đơn. Giữ lại biên lai và liên hệ để được đối soát."
                : "Nếu bạn đã chuyển khoản, đơn sẽ tự cập nhật khi ngân hàng báo về. Mở lại trang này sau ít phút."
            }
          />
        )}

        {error && (
          <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-700">{error}</p>
        )}

        {payment && (
          <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-5 text-sm">
            <dt className="text-ink-muted">Mã đơn</dt>
            <dd className="text-right font-mono text-ink">{payment.orderCode}</dd>
            <dt className="text-ink-muted">Gói</dt>
            <dd className="text-right text-ink">{planNames[payment.planCode] ?? payment.planCode}</dd>
            <dt className="text-ink-muted">Số tiền</dt>
            <dd className="text-right text-ink">{formatDong(payment.amount)}</dd>
            <dt className="text-ink-muted">Trạng thái</dt>
            <dd className="text-right text-ink">{PAYMENT_STATUS_LABEL[payment.status]}</dd>
            {payment.paidAt && (
              <>
                <dt className="text-ink-muted">Thời điểm trả</dt>
                <dd className="text-right text-ink">{formatDate(payment.paidAt)}</dd>
              </>
            )}
          </dl>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          {needLogin ? (
            <Link
              href={`/login?next=${encodeURIComponent(`/billing/result?orderCode=${query.orderCode}`)}`}
              className="rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover"
            >
              Đăng nhập
            </Link>
          ) : (
            <Link href="/library" className="rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover">
              Vào thư viện bài
            </Link>
          )}
          <Link href="/pricing" className="rounded-full border border-line px-4 py-2.5 text-sm text-ink hover:bg-surface-2">
            Xem bảng giá
          </Link>
          <Link href="/progress" className="rounded-full border border-line px-4 py-2.5 text-sm text-ink hover:bg-surface-2">
            Tiến độ của tôi
          </Link>
        </div>
      </div>
    </div>
  );
}

function Head({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex items-start gap-3">
      {icon}
      <div>
        <h1 className="font-display text-xl text-ink">{title}</h1>
        <p className="mt-1 text-sm text-ink-muted">{body}</p>
      </div>
    </div>
  );
}

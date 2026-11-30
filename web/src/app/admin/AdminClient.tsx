"use client";

import { BuildingComplex, CircleCheck, CircleX, Search, TriangleAlert, Upload } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  getOverview,
  grantPlan,
  listAllPayments,
  listUsers,
  TIER_LABEL_SHORT,
  type AdminPayment,
  type AdminUser,
  type Overview,
} from "@/lib/api/admin";
import { useAuth } from "@/lib/api/auth";
import { formatDate, formatDong, PAYMENT_STATUS_LABEL } from "@/lib/api/billing";
import { errorMessage, toast } from "@/lib/state/toastStore";
import { FeedbackSection } from "./FeedbackSection";
import { ModerationSection } from "./ModerationSection";
import { PAGE_SIZE, Pager } from "./Pager";
import { PageHero } from "@/components/layout/PageHero";
import { PAGE_HERO } from "@/lib/pageHeroes";
import { SignInRequired } from "@/components/layout/SignInRequired";


/** Gói cấp tay được: giống danh sách bán trên web, không có gói trường (mở bằng /admin/orgs). */
const GRANT_PLANS = [
  { code: "premium_1m", label: "Premium 1 tháng" },
  { code: "premium_6m", label: "Premium 6 tháng" },
  { code: "premium_12m", label: "Premium 12 tháng" },
];

export default function AdminClient() {
  const { user } = useAuth();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Lỗi hiện cả ở dải đỏ trong trang (để đọc lại) và ở thông báo nổi (để thấy ngay). */
  const report = useCallback((message: string) => {
    setError(message);
    toast.error(message);
  }, []);

  const reloadOverview = useCallback(() => {
    getOverview()
      .then(setOverview)
      .catch((e: unknown) => report(errorMessage(e)));
  }, [report]);

  useEffect(() => {
    if (user?.isAdmin) reloadOverview();
  }, [user, reloadOverview]);

  if (!user || !user.isAdmin) {
    return <SignInRequired title="Quản trị" reason="Trang này chỉ dành cho quản trị viên hệ thống." next="/admin" adminOnly />;
  }

  const jobsFailed = overview?.jobs.failed ?? 0;
  const jobsRunning =
    (overview?.jobs.queued ?? 0) +
    (overview?.jobs.uploading ?? 0) +
    (overview?.jobs.running ?? 0) +
    (overview?.jobs.downloading ?? 0);

  return (
    <>
    <PageHero
      {...PAGE_HERO.admin}
      actions={
        <>
          <Link href="/admin/orgs" className="btn-pill btn-outline-light">
            <BuildingComplex className="size-4" aria-hidden />
            Quản lý trung tâm
          </Link>
          <Link href="/upload" className="btn-pill btn-outline-light">
            <Upload className="size-4" aria-hidden />
            Job phân tích
          </Link>
        </>
      }
    />
    <div className="mx-auto w-full max-w-7xl px-5 py-8">

      {error && (
        <p className="mt-4 rounded-xl border border-red-400/20 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
      )}

      {overview === null ? (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-surface-2" />
          ))}
        </div>
      ) : (
        <>
          <section className="mt-6">
            <h2 className="sr-only">Số liệu tổng quan</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile
                label="Người dùng"
                value={String(overview.users.total)}
                sub={`${overview.users.newRecent} người mới trong ${overview.recentDays} ngày`}
              />
              <Tile
                label="Buổi tập đã lưu"
                value={String(overview.practice.sessions)}
                sub={`${overview.practice.sessionsRecent} buổi trong ${overview.recentDays} ngày`}
              />
              <Tile
                label="Bài trong thư viện"
                value={String(overview.songs.total)}
                sub={`${overview.songs.public} công khai, ${overview.songs.pendingReview} chờ duyệt, ${overview.songs.openReports} báo vi phạm`}
                warn={overview.songs.pendingReview + overview.songs.openReports > 0}
              />
              <Tile
                label={`Doanh thu ${overview.revenueDays} ngày`}
                value={formatDong(overview.billing.revenueRecent)}
                sub={`Tổng từ trước tới nay ${formatDong(overview.billing.revenueTotal)}`}
              />
              <Tile
                label="Gói đang hiệu lực"
                value={String(overview.billing.activeSubscriptions)}
                sub={`${overview.billing.pendingPayments} đơn chờ thanh toán`}
              />
              <Tile
                label="Trung tâm đang trong hạn"
                value={`${overview.school.orgsActive}/${overview.school.orgs}`}
                sub={`${overview.school.classes} lớp, ${overview.school.assignments} bài giao`}
              />
              <Tile
                label="Job phân tích đang chạy"
                value={String(jobsRunning)}
                sub={`${overview.jobs.succeeded ?? 0} đã xong`}
              />
              <Tile
                label="Job lỗi"
                value={String(jobsFailed)}
                sub={jobsFailed > 0 ? "Mở trang Job phân tích để xem chi tiết" : "Không có job nào lỗi"}
                warn={jobsFailed > 0}
              />
            </div>
          </section>

          <SystemCard overview={overview} />
        </>
      )}

      <ModerationSection onChanged={reloadOverview} onError={report} />
      <UsersSection onGranted={reloadOverview} onError={report} />
      <FeedbackSection onError={report} />
      <PaymentsSection onError={report} />
    </div>
    </>
  );
}

function Tile({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className={`rounded-2xl border px-4 py-3 ${warn ? "border-amber-300 bg-amber-50" : "border-line bg-surface-2"}`}>
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>}
    </div>
  );
}

/** Trạng thái bật/tắt: luôn có CHỮ đi kèm icon, không bao giờ chỉ dựa vào màu. */
function Flag({ on, onText, offText }: { on: boolean; onText: string; offText: string }) {
  return on ? (
    <span className="inline-flex items-center gap-1.5 text-mint-ink">
      <CircleCheck className="size-4" aria-hidden />
      {onText}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-ink-muted">
      <CircleX className="size-4" aria-hidden />
      {offText}
    </span>
  );
}

function SystemCard({ overview }: { overview: Overview }) {
  const s = overview.system;
  return (
    <section className="card mt-6 p-5">
      <h2 className="font-display text-lg text-ink">Tình trạng hệ thống</h2>
      <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Row label="Môi trường" value={s.environment} />
        <Row label="Nơi chạy phân tích" value={s.dispatcher === "kaggle" ? "Kaggle (có GPU)" : "Thủ công"} />
        <Row label="Lưu file" value={s.storageBackend === "s3" ? "S3 (Supabase)" : "Ổ đĩa máy chủ"} />
        <Row label="Thanh toán PayOS" node={<Flag on={s.payosEnabled} onText="Đã bật" offText="Chưa cấu hình" />} />
        <Row label="Gửi email" node={<Flag on={s.emailEnabled} onText="Đã bật" offText="Chưa cấu hình" />} />
        {(s.planLimits ?? []).map((p) => (
          <Row key={p.name} label={`Giới hạn ${p.name}`} value={p.limits.join("; ")} />
        ))}
        <Row label="Email đã xác minh" value={`${overview.users.emailVerified}/${overview.users.total} tài khoản`} />
        <Row label="Quản trị viên" value={`${overview.users.admins} tài khoản`} />
      </dl>
      {!s.payosEnabled && (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-700">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Chưa có khóa PayOS nên người dùng không mua gói trực tiếp được. Bảng giá đang hiện
            {" "}
            <strong>Sắp mở thanh toán</strong>. Trong lúc đó cấp gói bằng tay ở bảng người dùng bên dưới.
          </span>
        </p>
      )}
    </section>
  );
}

function Row({ label, value, node }: { label: string; value?: string; node?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2">
      <dt className="shrink-0 text-ink-muted">{label}</dt>
      <dd className="text-right text-ink">{node ?? value}</dd>
    </div>
  );
}

function UsersSection({ onGranted, onError }: { onGranted: () => void; onError: (m: string) => void }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; items: AdminUser[] } | null>(null);
  const [granting, setGranting] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(() => {
    listUsers(q, PAGE_SIZE, page * PAGE_SIZE)
      .then(setData)
      .catch((e: unknown) => onError(errorMessage(e)));
  }, [q, page, onError]);

  useEffect(load, [load]);

  async function grant(email: string, planCode: string) {
    setGranting(email);
    setMessage(null);
    try {
      await grantPlan(email, planCode);
      setMessage(`Đã cấp gói cho ${email}.`);
      toast.success(`Đã cấp gói cho ${email}.`);
      load();
      onGranted();
    } catch (e: unknown) {
      onError(errorMessage(e));
    } finally {
      setGranting(null);
    }
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="font-display text-xl text-ink">Người dùng{data ? ` (${data.total})` : ""}</h2>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <label className="sr-only" htmlFor="admin-search">
            Tìm theo email
          </label>
          <input
            id="admin-search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
            placeholder="Tìm theo email"
            className="w-64 rounded-full border border-line bg-surface py-2.5 pl-9 pr-3 text-sm text-ink outline-none focus:border-brand"
          />
        </div>
      </div>

      {message && <p className="mt-3 text-sm text-mint-ink">{message}</p>}

      {data === null ? (
        <div className="card mt-4 h-40 animate-pulse" />
      ) : data.items.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted">
          Không có tài khoản nào khớp.
        </p>
      ) : (
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full min-w-[54rem] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-[0.14em] text-ink-muted">
                <th className="px-5 py-3 font-semibold">Email</th>
                <th className="px-3 py-3 font-semibold">Gói</th>
                <th className="px-3 py-3 font-semibold">Hết hạn</th>
                <th className="px-3 py-3 font-semibold">Bài</th>
                <th className="px-3 py-3 font-semibold">Buổi tập</th>
                <th className="px-3 py-3 font-semibold">Tạo ngày</th>
                <th className="px-5 py-3 font-semibold">Cấp gói</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.items.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3 text-ink">
                    {u.email}
                    <span className="ml-2 inline-flex gap-1.5 align-middle">
                      {u.isAdmin && (
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
                          admin
                        </span>
                      )}
                      {!u.emailVerified && (
                        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-ink-muted">
                          chưa xác minh
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-ink">
                    {/* Admin được bỏ qua mọi hạn mức, không phải đang dùng gói Premium: ghi rõ kẻo hiểu nhầm. */}
                    {u.source === "admin" ? "Không giới hạn" : TIER_LABEL_SHORT[u.tier]}
                    {u.orgName && <span className="block text-xs text-ink-muted">{u.orgName}</span>}
                  </td>
                  <td className="px-3 py-3 text-ink-muted">{u.expiresAt ? formatDate(u.expiresAt) : "-"}</td>
                  <td className="px-3 py-3 tabular-nums text-ink">{u.songCount}</td>
                  <td className="px-3 py-3 tabular-nums text-ink">{u.sessionCount}</td>
                  <td className="px-3 py-3 text-ink-muted">{formatDate(u.createdAt)}</td>
                  <td className="px-5 py-3">
                    <label className="sr-only" htmlFor={`grant-${u.id}`}>
                      Cấp gói cho {u.email}
                    </label>
                    <select
                      id={`grant-${u.id}`}
                      value=""
                      disabled={granting === u.email}
                      onChange={(e) => e.target.value && grant(u.email, e.target.value)}
                      className="rounded-full border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                    >
                      <option value="">Chọn gói</option>
                      {GRANT_PLANS.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data !== null && <Pager page={page} total={data.total} onPage={setPage} />}
    </section>
  );
}

function PaymentsSection({ onError }: { onError: (m: string) => void }) {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; items: AdminPayment[] } | null>(null);

  useEffect(() => {
    listAllPayments(status || undefined, PAGE_SIZE, page * PAGE_SIZE)
      .then(setData)
      .catch((e: unknown) => onError(errorMessage(e)));
  }, [status, page, onError]);

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="font-display text-xl text-ink">Thanh toán{data ? ` (${data.total})` : ""}</h2>
        <div>
          <label className="sr-only" htmlFor="payment-status">
            Lọc theo trạng thái
          </label>
          <select
            id="payment-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(0);
            }}
            className="rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
          >
            <option value="">Mọi trạng thái</option>
            {(["pending", "paid", "cancelled", "expired", "failed"] as const).map((s) => (
              <option key={s} value={s}>
                {PAYMENT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {data === null ? (
        <div className="card mt-4 h-28 animate-pulse" />
      ) : data.items.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted">
          Chưa có đơn nào.
        </p>
      ) : (
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full min-w-[48rem] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-[0.14em] text-ink-muted">
                <th className="px-5 py-3 font-semibold">Mã đơn</th>
                <th className="px-3 py-3 font-semibold">Người mua</th>
                <th className="px-3 py-3 font-semibold">Gói</th>
                <th className="px-3 py-3 font-semibold">Số tiền</th>
                <th className="px-3 py-3 font-semibold">Trạng thái</th>
                <th className="px-3 py-3 font-semibold">Mã giao dịch</th>
                <th className="px-5 py-3 font-semibold">Thời điểm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.items.map((p) => (
                <tr key={p.orderCode}>
                  <td className="px-5 py-3 font-mono text-ink">{p.orderCode}</td>
                  <td className="px-3 py-3 text-ink">{p.email ?? "-"}</td>
                  <td className="px-3 py-3 text-ink-muted">{p.planCode}</td>
                  <td className="px-3 py-3 tabular-nums text-ink">{formatDong(p.amount)}</td>
                  <td className="px-3 py-3">
                    <PaymentStatusText status={p.status} />
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-ink-muted">{p.reference ?? "-"}</td>
                  <td className="px-5 py-3 text-ink-muted">{formatDate(p.paidAt ?? p.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data !== null && <Pager page={page} total={data.total} onPage={setPage} />}
    </section>
  );
}

/** Màu trạng thái luôn kèm chữ, không bao giờ chỉ dựa vào màu để phân biệt. */
function PaymentStatusText({ status }: { status: AdminPayment["status"] }) {
  const label = PAYMENT_STATUS_LABEL[status];
  if (status === "paid") {
    return (
      <span className="inline-flex items-center gap-1.5 text-mint-ink">
        <CircleCheck className="size-4" aria-hidden />
        {label}
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-rose-700">
        <TriangleAlert className="size-4" aria-hidden />
        {label}
      </span>
    );
  }
  return <span className="text-ink-muted">{label}</span>;
}

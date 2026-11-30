/**
 * Gói cước và thanh toán. Kiểu dữ liệu bám theo hợp đồng của server:
 * `server/app/routers/billing.py` và `server/app/services/billing.py`.
 */
import { apiFetch } from "./client";

export type PlanTier = "free" | "premium" | "song_pack" | "education";

export interface Plan {
  code: string;
  name: string;
  tier: PlanTier;
  months: number;
  /** Đồng. */
  price: number;
  description: string;
  purchasable: boolean;
  /** Các ý ngắn (máy chủ từ 2026-09-19); máy chủ cũ không có. */
  features?: string[];
  /** Giới hạn của gói (máy chủ từ 2026-11-19). */
  limits?: string[];
  /** Lượt tải bài / lượt hỏi trợ lý của một kỳ. */
  uploads?: number;
  chat?: number;
}

export interface Entitlement {
  tier: Exclude<PlanTier, "song_pack">;
  source: "free" | "subscription" | "org" | "admin";
  planCode: string | null;
  expiresAt: string | null;
  canTeach: boolean;
  org: { id: string; name: string; role: "owner" | "teacher" | "student" } | null;
}

export type UploadSourceKind = "admin" | "org" | "premium" | "song_pack" | "free";

export interface UploadSource {
  kind: UploadSourceKind;
  /** -1 = không giới hạn. */
  quota: number;
  used: number;
  remaining: number;
  endsAt: string | null;
}

export interface Usage {
  /** Tổng lượt tải bài còn lại từ mọi nguồn; -1 = không giới hạn. */
  uploadsRemaining: number;
  uploadSources: UploadSource[];
  chat: { kind: string; quota: number; used: number; remaining: number };
  songCount: number;
}

export interface PlanPeriod {
  id: number;
  kind: "premium" | "song_pack";
  planCode: string;
  startsAt: string;
  endsAt: string;
  uploadQuota: number;
  uploadsUsed: number;
  chatQuota: number;
}

export interface BillingMe {
  entitlement: Entitlement;
  usage: Usage;
  /** Các kỳ chưa hết hạn, kể cả kỳ Premium đã mua nối đuôi chưa bắt đầu. */
  periods: PlanPeriod[];
  subscription: { planCode: string; source: string; startedAt: string; expiresAt: string } | null;
  payosEnabled: boolean;
  practiceReminders: boolean;
}

export type PaymentStatus = "pending" | "paid" | "cancelled" | "expired" | "failed";

export interface Payment {
  id: string;
  orderCode: number;
  planCode: string;
  amount: number;
  status: PaymentStatus;
  checkoutUrl: string | null;
  createdAt: string;
  paidAt: string | null;
}

export const UNLIMITED = -1;

/** "69.000 đ". Dùng dấu chấm phân nhóm theo cách viết tiền Việt Nam. */
export function formatDong(amount: number): string {
  return `${amount.toLocaleString("vi-VN")} đ`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function formatLimit(value: number): string {
  return value === UNLIMITED ? "không giới hạn" : String(value);
}

export const TIER_LABEL: Record<PlanTier, string> = {
  free: "Free",
  premium: "Premium",
  song_pack: "Pay-per-song",
  education: "Education (trung tâm)",
};

export const UPLOAD_SOURCE_LABEL: Record<UploadSourceKind, string> = {
  admin: "Quản trị viên",
  org: "Trung tâm (tháng này)",
  premium: "Kỳ Premium hiện tại",
  song_pack: "Pay-per-song",
  free: "Gói Free",
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: "Chờ thanh toán",
  paid: "Đã thanh toán",
  cancelled: "Đã hủy",
  expired: "Hết hạn",
  failed: "Không hợp lệ",
};

export const listPlans = () => apiFetch<Plan[]>("/billing/plans");
export const getBillingMe = () => apiFetch<BillingMe>("/billing/me");
export const listPayments = () => apiFetch<Payment[]>("/billing/payments");
export const getPayment = (orderCode: number) => apiFetch<Payment>(`/billing/payments/${orderCode}`);
export const cancelPayment = (orderCode: number) =>
  apiFetch<Payment>(`/billing/payments/${orderCode}/cancel`, { method: "POST" });

export const setPracticeReminders = (enabled: boolean) =>
  apiFetch<{ practiceReminders: boolean }>("/billing/reminders", { method: "PUT", body: JSON.stringify({ enabled }) });

export const createCheckout = (planCode: string) =>
  apiFetch<Payment>("/billing/checkout", { method: "POST", body: JSON.stringify({ planCode }) });

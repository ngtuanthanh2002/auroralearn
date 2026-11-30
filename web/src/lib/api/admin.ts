/** Trang quản trị. Theo `server/app/routers/admin.py`. */
import { apiFetch } from "./client";
import type { PaymentStatus } from "./billing";

export interface Overview {
  users: { total: number; admins: number; emailVerified: number; newRecent: number };
  songs: { total: number; public: number; pendingReview: number; openReports: number };
  practice: { sessions: number; sessionsRecent: number };
  jobs: Record<string, number>;
  school: { orgs: number; orgsActive: number; classes: number; assignments: number };
  billing: {
    activeSubscriptions: number;
    paidPayments: number;
    revenueTotal: number;
    revenueRecent: number;
    pendingPayments: number;
  };
  system: {
    dispatcher: string;
    payosEnabled: boolean;
    emailEnabled: boolean;
    storageBackend: string;
    environment: string;
    /** Giới hạn từng gói như bảng giá (máy chủ từ 2026-11-19; bản cũ không có). */
    planLimits?: { name: string; limits: string[] }[];
  };
  recentDays: number;
  revenueDays: number;
}

export interface AdminUser {
  id: number;
  email: string;
  isAdmin: boolean;
  emailVerified: boolean;
  createdAt: string;
  tier: "free" | "premium" | "education";
  source: string;
  expiresAt: string | null;
  orgName: string | null;
  songCount: number;
  sessionCount: number;
}

export interface AdminPayment {
  orderCode: number;
  email: string | null;
  planCode: string;
  amount: number;
  status: PaymentStatus;
  reference: string | null;
  createdAt: string;
  paidAt: string | null;
}

export const getOverview = () => apiFetch<Overview>("/admin/overview");

export const listUsers = (q: string, limit = 25, offset = 0) =>
  apiFetch<{ total: number; items: AdminUser[] }>(
    `/admin/users?limit=${limit}&offset=${offset}${q ? `&q=${encodeURIComponent(q)}` : ""}`,
  );

export const listAllPayments = (status?: string, limit = 25, offset = 0) =>
  apiFetch<{ total: number; items: AdminPayment[] }>(
    `/admin/payments?limit=${limit}&offset=${offset}${status ? `&status=${status}` : ""}`,
  );

/** Cấp gói premium bằng tay (dùng lại endpoint sẵn có của phần thanh toán). */
export const grantPlan = (email: string, planCode: string) =>
  apiFetch<{ email: string }>("/billing/grant", {
    method: "POST",
    body: JSON.stringify({ email, planCode }),
  });

export const TIER_LABEL_SHORT: Record<AdminUser["tier"], string> = {
  free: "Free",
  premium: "Premium",
  education: "Trung tâm",
};

/** Kiểm duyệt (khách yêu cầu 2026-09-19, giảm rủi ro bản quyền). Theo `_song_row`, `_report_row` của server. */
export interface ModerationSong {
  id: string;
  title: string;
  artist: string | null;
  source: string;
  ownerEmail: string | null;
  isPublic: boolean;
  publishState: "private" | "pending" | "public" | "rejected" | "removed";
  moderationNote: string | null;
  requestedAt: string | null;
  rightsConfirmedAt: string | null;
  createdAt: string | null;
}

export interface CopyrightReportRow {
  id: number;
  status: "open" | "removed" | "deleted" | "rejected";
  songId: string | null;
  songTitle: string;
  song: ModerationSong | null;
  name: string;
  email: string;
  reason: string;
  evidenceUrl: string | null;
  resolutionNote: string | null;
  createdAt: string | null;
  resolvedAt: string | null;
}

export const getModeration = () =>
  apiFetch<{ pendingSongs: ModerationSong[]; openReports: CopyrightReportRow[]; recentReports: CopyrightReportRow[] }>(
    "/admin/moderation",
  );

export const moderateSong = (songId: string, approve: boolean, note?: string) =>
  apiFetch<ModerationSong>(`/admin/songs/${encodeURIComponent(songId)}/moderate`, {
    method: "POST",
    body: JSON.stringify({ approve, note: note || null }),
  });

export const resolveReport = (reportId: number, action: "remove" | "delete" | "reject", note?: string) =>
  apiFetch<{ id: number; status: string; closed: number }>(`/admin/reports/${reportId}/resolve`, {
    method: "POST",
    body: JSON.stringify({ action, note: note || null }),
  });

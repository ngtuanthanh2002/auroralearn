/** Đánh giá trải nghiệm sau khi chơi xong bài. Theo `server/app/routers/feedback.py` và `admin.py` (khách yêu cầu 2026-10-05). */
import { apiFetch } from "./client";

/** Cùng thứ tự và cùng mã với `FEEDBACK_TAGS` của server. `good`: thẻ khen, hiện khi chấm từ 4 sao. */
export const FEEDBACK_TAGS = [
  { code: "easy", label: "Dễ dùng", good: true },
  { code: "scoring_accurate", label: "Chấm điểm đúng", good: true },
  { code: "sound_good", label: "Âm thanh hay", good: true },
  { code: "notes_clear", label: "Nốt rơi dễ theo", good: true },
  { code: "helpful", label: "Giúp tôi tiến bộ", good: true },
  { code: "scoring_wrong", label: "Chấm chưa đúng", good: false },
  { code: "sound_lag", label: "Âm thanh trễ hoặc rè", good: false },
  { code: "confusing", label: "Khó hiểu cách dùng", good: false },
  { code: "camera_hard", label: "Camera khó dùng", good: false },
  { code: "slow", label: "Web chậm", good: false },
] as const;

export type FeedbackTag = (typeof FEEDBACK_TAGS)[number]["code"];

export const FEEDBACK_TAG_LABEL: Record<string, string> = Object.fromEntries(FEEDBACK_TAGS.map((t) => [t.code, t.label]));

export const RATING_LABEL: Record<number, string> = {
  1: "Rất không hài lòng",
  2: "Chưa hài lòng",
  3: "Bình thường",
  4: "Hài lòng",
  5: "Rất hài lòng",
};

export interface FeedbackInput {
  rating: number;
  tags: FeedbackTag[];
  comment?: string;
  allowQuote: boolean;
  songId?: string;
  sessionId?: string;
  mode?: "play" | "wait";
  instrument?: string;
  inputSource?: string;
  score?: number;
}

export const sendFeedback = (body: FeedbackInput) =>
  apiFetch<{ id: number }>("/feedback", { method: "POST", body: JSON.stringify(body) });

export interface FeedbackRow {
  id: number;
  rating: number;
  tags: string[];
  comment: string | null;
  allowQuote: boolean;
  email: string | null;
  songId: string | null;
  songTitle: string | null;
  mode: string | null;
  instrument: string | null;
  inputSource: string | null;
  score: number | null;
  createdAt: string;
}

export interface FeedbackSummary {
  count: number;
  average: number | null;
  distribution: Record<string, number>;
  tags: Record<string, number>;
  recent7d: number;
  quotable: number;
}

function query(rating: number | null, quotable: boolean): string {
  const p = new URLSearchParams();
  if (rating) p.set("rating", String(rating));
  if (quotable) p.set("quotable", "true");
  return p.toString();
}

export const listFeedback = (rating: number | null, quotable: boolean, limit = 25, offset = 0) =>
  apiFetch<{ summary: FeedbackSummary; total: number; items: FeedbackRow[] }>(
    `/admin/feedback?limit=${limit}&offset=${offset}&${query(rating, quotable)}`,
  );

export const feedbackCsvPath = (rating: number | null, quotable: boolean) => `/admin/feedback.csv?${query(rating, quotable)}`;

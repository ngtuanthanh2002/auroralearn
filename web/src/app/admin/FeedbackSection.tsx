"use client";

import { Download, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDate } from "@/lib/api/billing";
import { downloadFile } from "@/lib/api/client";
import {
  FEEDBACK_TAG_LABEL,
  FEEDBACK_TAGS,
  feedbackCsvPath,
  listFeedback,
  type FeedbackRow,
  type FeedbackSummary,
} from "@/lib/api/feedback";
import { errorMessage } from "@/lib/state/toastStore";
import { PAGE_SIZE, Pager } from "./Pager";

const MODE_LABEL: Record<string, string> = { play: "Chấm điểm", wait: "Chờ nốt" };
const INSTRUMENT_LABEL: Record<string, string> = { piano: "Piano", "dan-tranh": "Đàn tranh", "dan-nguyet": "Đàn nguyệt", guitar: "Guitar" };

/**
 * Đánh giá trải nghiệm người dùng gửi sau khi chơi xong bài (khách yêu cầu 2026-10-05, làm minh chứng độ hoàn thiện).
 * Số tổng hợp tính trên TOÀN BỘ đánh giá; bộ lọc chỉ áp vào bảng và file CSV. CSV không có email người gửi.
 */
export function FeedbackSection({ onError }: { onError: (m: string) => void }) {
  const [rating, setRating] = useState<number | null>(null);
  const [quotable, setQuotable] = useState(false);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ summary: FeedbackSummary; total: number; items: FeedbackRow[] } | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    listFeedback(rating, quotable, PAGE_SIZE, page * PAGE_SIZE)
      .then(setData)
      .catch((e: unknown) => onError(errorMessage(e)));
  }, [rating, quotable, page, onError]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadFile(feedbackCsvPath(rating, quotable), "aurora-danh-gia.csv");
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const summary = data?.summary;

  return (
    <section className="mt-8" data-testid="admin-feedback">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="font-display text-xl text-ink">Đánh giá của người dùng{summary ? ` (${summary.count})` : ""}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="feedback-rating">
            Lọc theo số sao
          </label>
          <select
            id="feedback-rating"
            value={rating ?? ""}
            onChange={(e) => {
              setRating(e.target.value ? Number(e.target.value) : null);
              setPage(0);
            }}
            className="rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
          >
            <option value="">Mọi số sao</option>
            {[5, 4, 3, 2, 1].map((v) => (
              <option key={v} value={v}>
                {v} sao
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={quotable}
              onChange={(e) => {
                setQuotable(e.target.checked);
                setPage(0);
              }}
            />
            Chỉ nhận xét được phép trích dẫn
          </label>
          <button
            type="button"
            onClick={() => void exportCsv()}
            disabled={exporting || !summary?.count}
            className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-2.5 text-sm font-semibold text-ink hover:bg-surface-2 disabled:opacity-50"
          >
            <Download className="size-4" aria-hidden />
            {exporting ? "Đang xuất..." : "Xuất CSV"}
          </button>
        </div>
      </div>

      {data === null || !summary ? (
        <div className="card mt-4 h-28 animate-pulse" />
      ) : summary.count === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted">
          Chưa có đánh giá nào. Người dùng chấm sao trong hộp kết quả sau khi chơi xong một bài.
        </p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 md:grid-cols-[14rem_1fr_1fr]">
            <div className="card flex flex-col justify-center px-5 py-4">
              <p className="text-xs uppercase tracking-[0.14em] text-ink-muted">Điểm trung bình</p>
              <p className="mt-1 flex items-center gap-1.5 text-3xl font-bold tabular-nums text-ink">
                {summary.average?.toFixed(2) ?? "-"}
                <Star className="size-6 fill-amber-400 text-amber-500" aria-hidden />
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {summary.count} đánh giá, {summary.recent7d} trong 7 ngày, {summary.quotable} cho phép trích dẫn
              </p>
            </div>
            <Distribution summary={summary} />
            <TagCounts summary={summary} />
          </div>

          {data.items.length === 0 ? (
            <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted">
              Không có đánh giá nào khớp bộ lọc.
            </p>
          ) : (
            <div className="card mt-4 overflow-x-auto">
              <table className="w-full min-w-[52rem] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.14em] text-ink-muted">
                    <th className="px-5 py-3 font-semibold">Số sao</th>
                    <th className="px-3 py-3 font-semibold">Nhận xét</th>
                    <th className="px-3 py-3 font-semibold">Bài và buổi chơi</th>
                    <th className="px-3 py-3 font-semibold">Người gửi</th>
                    <th className="px-5 py-3 font-semibold">Thời điểm</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.items.map((f) => (
                    <tr key={f.id} className="align-top">
                      <td className="px-5 py-3 whitespace-nowrap font-semibold tabular-nums text-ink">
                        {f.rating}/5
                      </td>
                      <td className="px-3 py-3 text-ink">
                        {f.comment ? <p className="max-w-md whitespace-pre-line">{f.comment}</p> : <span className="text-ink-muted">-</span>}
                        {f.tags.length > 0 && (
                          <p className="mt-1 text-xs text-ink-muted">{f.tags.map((t) => FEEDBACK_TAG_LABEL[t] ?? t).join(", ")}</p>
                        )}
                        {f.allowQuote && <p className="mt-1 text-xs font-semibold text-teal-700">Cho phép trích dẫn</p>}
                      </td>
                      <td className="px-3 py-3 text-ink-muted">
                        <p className="text-ink">{f.songTitle ?? "-"}</p>
                        <p className="text-xs">
                          {[
                            f.mode ? MODE_LABEL[f.mode] ?? f.mode : null,
                            f.instrument ? INSTRUMENT_LABEL[f.instrument] ?? f.instrument : null,
                            f.score !== null ? `${Math.round(f.score)} điểm` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-ink-muted">{f.email ?? "Khách"}</td>
                      <td className="px-5 py-3 whitespace-nowrap text-ink-muted">{formatDate(f.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={page} total={data.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}

/** Phân bố số sao: thanh ngang dựng bằng HTML (một chuỗi số liệu, một màu), luôn kèm số đếm bằng chữ. */
function Distribution({ summary }: { summary: FeedbackSummary }) {
  const max = Math.max(1, ...Object.values(summary.distribution));
  return (
    <div className="card px-5 py-4">
      <p className="text-xs uppercase tracking-[0.14em] text-ink-muted">Phân bố số sao</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {[5, 4, 3, 2, 1].map((v) => {
          const n = summary.distribution[String(v)] ?? 0;
          return (
            <li key={v} className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center gap-2 text-xs">
              <span className="text-ink-muted">{v} sao</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-surface-2">
                <span className="block h-full rounded-full bg-[#2f4bd8]" style={{ width: `${(100 * n) / max}%` }} />
              </span>
              <span className="text-right tabular-nums text-ink">{n}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TagCounts({ summary }: { summary: FeedbackSummary }) {
  const rows = FEEDBACK_TAGS.map((t) => ({ ...t, n: summary.tags[t.code] ?? 0 })).filter((t) => t.n > 0);
  return (
    <div className="card px-5 py-4">
      <p className="text-xs uppercase tracking-[0.14em] text-ink-muted">Thẻ được chọn</p>
      {rows.length === 0 ? (
        <p className="mt-2 text-xs text-ink-muted">Chưa ai chọn thẻ nào.</p>
      ) : (
        <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
          {rows.map((t) => (
            <li key={t.code} className="flex justify-between gap-2">
              <span className={t.good ? "text-ink" : "text-rose-700"}>{t.label}</span>
              <span className="tabular-nums text-ink">{t.n}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

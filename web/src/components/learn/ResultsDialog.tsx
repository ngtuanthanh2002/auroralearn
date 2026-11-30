"use client";

import { ArrowRight, Check, PartyPopper, Route } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PASS_SCORE, stepNumber, stepTitle, type PathHand } from "@/lib/learn/handPath";
import type { WeakBar } from "@/lib/practice/report";
import type { PerformanceResult } from "@/lib/scoring/matcher";
import { FeedbackPrompt, type FeedbackContext } from "./FeedbackPrompt";

export type SessionSummary =
  | { mode: "play"; result: PerformanceResult; expectedCount: number; weakBars: WeakBar[] }
  | { mode: "wait"; correct: number; wrong: number; expectedCount: number; durationSec: number };

/** Kết quả của lượt vừa chơi đối với lộ trình tay phải -> tay trái -> hai tay (lib/learn/handPath.ts). */
export interface PathOutcome {
  hand: PathHand;
  score: number;
  /** Lượt phủ trọn bài (luyện lặp một ô nhịp không tính). */
  counted: boolean;
  passed: boolean;
  /** Bước nên tập tiếp sau lượt này; null = đã đạt cả ba bước. */
  next: PathHand | null;
  /** Chưa đạt trong khi Hợp âm một chạm đang bật (nốt tự kêu không tính điểm). */
  assistBlocked: boolean;
}

interface ResultsDialogProps {
  summary: SessionSummary;
  saveState: "idle" | "saving" | "saved" | "skipped" | "error";
  saveMessage?: string;
  onRetry: () => void;
  onPracticeBar: (bar: WeakBar) => void;
  onClose: () => void;
  /** Bối cảnh buổi chơi gửi kèm đánh giá trải nghiệm. */
  feedback?: FeedbackContext;
  path?: PathOutcome;
  onGoStep?: (hand: PathHand) => void;
}

export function ResultsDialog({ summary, saveState, saveMessage, onRetry, onPracticeBar, onClose, feedback, path, onGoStep }: ResultsDialogProps) {
  const pathname = usePathname();
  const score =
    summary.mode === "play"
      ? summary.result.overall
      : summary.expectedCount > 0
        ? Math.round((100 * summary.correct) / Math.max(summary.expectedCount, summary.correct + summary.wrong))
        : 0;
  // Cùng token --hit / --wrong trong globals.css; mức giữa dùng màu cam của bảng nền sáng
  const ringColor = score >= 85 ? "#0d9488" : score >= 60 ? "#d97706" : "#dc2626";
  const circumference = 2 * Math.PI * 52;

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        className="card max-h-[calc(100dvh-2rem)] w-full max-w-2xl overflow-y-auto p-6 md:p-8"
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 26 }}
      >
        <div className="flex flex-col items-center gap-6 md:flex-row">
          <div className="relative h-36 w-36 shrink-0">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
              <circle cx="60" cy="60" r="52" stroke="rgba(14,24,111,0.10)" strokeWidth="10" fill="none" />
              <motion.circle
                cx="60"
                cy="60"
                r="52"
                stroke={ringColor}
                strokeWidth="10"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: circumference }}
                animate={{ strokeDashoffset: circumference * (1 - score / 100) }}
                transition={{ duration: 1.1, ease: "easeOut" }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-4xl font-extrabold">{score}</span>
              <span className="text-xs text-ink-muted">điểm</span>
            </div>
          </div>

          <div className="w-full">
            {/* Nhận xét theo ngưỡng điểm, dùng lối diễn đạt của giáo trình thay vì lời khen chung chung. */}
            <h2 className="font-display text-2xl text-ink">
              {score >= 85 ? (
                <>
                  <PartyPopper className="mr-2 inline-block size-5 align-[-0.2em] text-amber-700" aria-hidden />
                  Đạt yêu cầu, có thể tăng tốc độ
                </>
              ) : score >= 60 ? (
                "Tạm đạt, cần luyện lại các ô nhịp sai"
              ) : (
                "Chưa đạt, nên hạ tốc độ và luyện từng phân đoạn"
              )}
            </h2>
            {summary.mode === "play" ? (
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <Stat label="Nốt đúng" value={`${summary.result.hits.length}/${summary.expectedCount}`} />
                <Stat label="Sai cao độ" value={String(summary.result.wrong.length)} tone="wrong" />
                <Stat label="Bỏ lỡ" value={String(summary.result.missedIds.length)} tone="missed" />
                <Stat label="Nốt thừa" value={String(summary.result.extraIndices.length)} />
                <Stat label="Lệch nhịp TB" value={`${Math.round(summary.result.timing.meanAbsOffset * 1000)} ms`} />
                <Stat
                  label="Xu hướng"
                  value={
                    summary.result.timing.count < 3
                      ? "-"
                      : summary.result.timing.meanOffset > 0.03
                        ? "Hay chậm"
                        : summary.result.timing.meanOffset < -0.03
                          ? "Hay vội"
                          : "Đều tay"
                  }
                />
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <Stat label="Nhấn đúng" value={`${summary.correct}/${summary.expectedCount}`} />
                <Stat label="Nhấn sai" value={String(summary.wrong)} tone="wrong" />
                <Stat label="Thời gian" value={`${Math.round(summary.durationSec)} giây`} />
              </div>
            )}
          </div>
        </div>

        {summary.mode === "play" && summary.weakBars.length > 0 && (
          <div className="mt-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Đoạn cần luyện</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {summary.weakBars.map((b) => (
                <button
                  key={b.bar}
                  onClick={() => onPracticeBar(b)}
                  className="rounded-xl border border-amber-300/30 bg-amber-50 px-3 py-2 text-left text-sm transition hover:bg-amber-300/20"
                >
                  <span className="font-semibold">Ô nhịp {b.bar + 1}</span>
                  <span className="ml-2 text-amber-700/80">
                    {b.errors}/{b.total} nốt lỗi · luyện chậm lại
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {path && <PathBox path={path} onGoStep={onGoStep} />}

        {feedback && <FeedbackPrompt context={feedback} />}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-muted">
            {saveState === "saving" && "Đang lưu kết quả…"}
            {saveState === "saved" && (
              <>
                <Check className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
                Đã lưu vào tiến độ của bạn
              </>
            )}
            {saveState === "skipped" && (
              <>
                Kết quả này chưa được lưu.{" "}
                <Link
                  href={`/login?next=${encodeURIComponent(pathname ?? "/library")}`}
                  className="font-semibold text-brand underline underline-offset-2 hover:text-ink"
                >
                  Đăng nhập
                </Link>{" "}
                để lưu tiến độ và nhận gợi ý luyện tập riêng.
              </>
            )}
            {saveState === "error" && `Không lưu được: ${saveMessage ?? ""}`}
          </p>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-surface-2">
              Đóng
            </button>
            <button onClick={onRetry} className="rounded-full bg-mint hover:bg-mint-hover px-4 py-2 text-sm font-bold text-brand">
              Chơi lại
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "wrong" | "missed" }) {
  const color = tone === "wrong" ? "text-rose-700" : tone === "missed" ? "text-amber-700" : "text-ink";
  return (
    <div className="rounded-full border border-line bg-surface-2 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wider text-ink-muted">{label}</p>
      <p className={`mt-0.5 text-lg font-bold ${color}`}>{value}</p>
    </div>
  );
}

function PathBox({ path, onGoStep }: { path: PathOutcome; onGoStep?: (hand: PathHand) => void }) {
  const n = stepNumber(path.hand);
  const goNext = path.next && path.next !== path.hand ? path.next : null;
  return (
    <div data-testid="path-outcome" className="mt-6 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm">
      <p className="flex items-center gap-2 font-semibold text-ink">
        <Route className="size-4 text-brand" aria-hidden />
        Lộ trình: bước {n}, {stepTitle(path.hand)}
      </p>
      <p className="mt-1 text-ink-muted">
        {!path.counted
          ? "Lượt này chỉ luyện một đoạn nên chưa tính vào lộ trình. Bỏ lặp và chơi trọn bài để qua bước."
          : path.passed
            ? path.next === null
              ? "Đạt. Bạn đã xong cả ba bước của bài này ở độ khó hiện tại: thử tăng tốc độ hoặc lên độ khó cao hơn."
              : `Đạt bước ${n}.`
            : `Cần ${PASS_SCORE} điểm khi chơi trọn bài để qua bước này, lượt này được ${Math.round(path.score)} điểm.`}
        {path.assistBlocked && (
          <span className="mt-1 block text-amber-700">
            Hợp âm một chạm đang bật: các nốt máy tự kêu không được tính là nốt đúng. Tắt nó trên thanh cài đặt để qua bước này.
          </span>
        )}
      </p>
      {goNext && path.passed && onGoStep && (
        <button
          type="button"
          data-testid="path-go-next"
          onClick={() => onGoStep(goNext)}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-bold text-white hover:bg-brand/90"
        >
          Sang bước {stepNumber(goNext)}: {stepTitle(goNext)}
          <ArrowRight className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

"use client";

import { Check, ChevronRight, Route } from "lucide-react";
import { PASS_SCORE, PATH_STEPS, isPassed, type PathHand, type PathProgress } from "@/lib/learn/handPath";

const STEP_HINT: Record<PathHand, string> = {
  right: "Bạn chơi giai điệu tay phải, máy đệm tay trái.",
  left: "Bạn chơi phần hợp âm tay trái, máy chơi giai điệu; tên hợp âm hiện trên vùng nốt rơi.",
  both: "Nốt rơi của cả hai tay cùng lúc, máy không đệm nữa.",
};

/**
 * Lộ trình 3 bước của một bài (khách yêu cầu 2026-11-27): tay phải, tay trái (hợp âm), ghép hai tay.
 * Thay cho ô chọn "Tay" trên thanh cài đặt: bấm một bước = chọn tay đó. Không khóa bước nào; bước đã đạt có dấu tích,
 * bước nên tập tiếp có nhãn "Tiếp theo". Gọn 2 hàng vì thanh này đẩy vùng nốt rơi xuống.
 */
export function HandPathBar({
  progress,
  current,
  recommended,
  difficultyLabel,
  disabled,
  onPick,
}: {
  progress: PathProgress;
  current: PathHand;
  recommended: PathHand | null;
  difficultyLabel: string;
  disabled: boolean;
  onPick: (hand: PathHand) => void;
}) {
  const doneCount = PATH_STEPS.filter((s) => isPassed(progress, s.hand)).length;
  return (
    <section data-testid="hand-path" aria-label="Lộ trình học bài" className="card px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
          <Route className="size-4 text-brand" aria-hidden />
          Lộ trình học bài
          <span className="font-semibold text-ink-muted" data-testid="hand-path-count">
            {doneCount}/{PATH_STEPS.length} bước
          </span>
        </h2>
        <p className="text-xs text-ink-muted">
          {STEP_HINT[current]} Qua bước khi chơi trọn bài từ {PASS_SCORE} điểm (độ khó {difficultyLabel}).
        </p>
      </div>
      <ol className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr] sm:items-stretch">
        {PATH_STEPS.map((step, i) => {
          const passed = isPassed(progress, step.hand);
          const active = current === step.hand;
          const best = progress[step.hand];
          const next = !passed && recommended === step.hand;
          return (
            <li key={step.hand} className="contents">
              {i > 0 && (
                <span className="hidden items-center text-ink-muted sm:flex" aria-hidden>
                  <ChevronRight className="size-4" />
                </span>
              )}
              <button
                type="button"
                data-testid={`hand-path-${step.hand}`}
                data-passed={passed ? "1" : "0"}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => onPick(step.hand)}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  active ? "border-brand bg-brand/5 ring-1 ring-brand" : "border-line hover:bg-surface-2"
                }`}
              >
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                    passed ? "bg-mint text-brand" : active ? "bg-brand text-white" : "border border-line text-ink-muted"
                  }`}
                >
                  {passed ? <Check className="size-4" aria-label="Đã đạt" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold leading-tight text-ink">
                    {step.title}
                    {next && <span className="rounded-full bg-mint px-2 py-0.5 text-[11px] font-bold text-brand">Tiếp theo</span>}
                  </span>
                  <span className={`block text-xs ${passed ? "font-semibold text-teal-700" : "text-ink-muted"}`}>
                    {best === undefined
                      ? "Chưa chơi trọn bài"
                      : passed
                        ? `Đạt, cao nhất ${Math.round(best)} điểm`
                        : `Cao nhất ${Math.round(best)}/${PASS_SCORE} điểm`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

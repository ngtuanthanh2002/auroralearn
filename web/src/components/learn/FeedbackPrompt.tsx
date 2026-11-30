"use client";

import { Check, Star } from "lucide-react";
import { useState } from "react";
import { FEEDBACK_TAGS, RATING_LABEL, sendFeedback, type FeedbackInput, type FeedbackTag } from "@/lib/api/feedback";
import { errorMessage } from "@/lib/state/toastStore";

export type FeedbackContext = Omit<FeedbackInput, "rating" | "tags" | "comment" | "allowQuote">;

/**
 * Chấm sao trải nghiệm ngay trong hộp kết quả (khách yêu cầu 2026-10-05, để có minh chứng độ hoàn thiện sản phẩm).
 * Không bật cửa sổ riêng, không bắt buộc: chỉ một hàng sao; bấm sao mới mở thẻ chọn nhanh + ô nhận xét.
 * Gửi xong thì khóa lại trong buổi chơi này (component được dựng lại mỗi lần hộp kết quả mở).
 */
export function FeedbackPrompt({ context }: { context: FeedbackContext }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [tags, setTags] = useState<FeedbackTag[]>([]);
  const [comment, setComment] = useState("");
  const [allowQuote, setAllowQuote] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  if (state === "sent") {
    return (
      <div className="mt-6 flex items-center gap-2 rounded-2xl border border-line bg-surface-2/60 px-4 py-3 text-sm text-ink" role="status">
        <Check className="size-4 text-teal-700" aria-hidden />
        Cảm ơn bạn đã đánh giá. Ý kiến của bạn giúp Aurora hoàn thiện hơn.
      </div>
    );
  }

  const shown = hover || rating;
  // Chấm cao thì gợi ý thẻ khen, chấm thấp thì gợi ý thẻ góp ý: hai nhóm cùng hiện thì người dùng phải đọc 10 thẻ.
  const tagOptions = rating === 0 ? [] : FEEDBACK_TAGS.filter((t) => (rating >= 4 ? t.good : rating <= 2 ? !t.good : true));

  const pick = (value: number) => {
    setRating(value);
    // Đổi nhóm thẻ thì bỏ các thẻ không còn hiện, tránh gửi thẻ người dùng không còn thấy.
    setTags((prev) => prev.filter((code) => FEEDBACK_TAGS.some((t) => t.code === code && (value >= 4 ? t.good : value <= 2 ? !t.good : true))));
  };

  const toggle = (code: FeedbackTag) => setTags((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));

  const submit = async () => {
    if (!rating) return;
    setState("sending");
    setError(null);
    try {
      await sendFeedback({ ...context, rating, tags, comment: comment.trim() || undefined, allowQuote: allowQuote && !!comment.trim() });
      setState("sent");
    } catch (e) {
      setState("error");
      setError(errorMessage(e, "Không gửi được đánh giá."));
    }
  };

  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface-2/60 px-4 py-3" aria-label="Đánh giá trải nghiệm" data-testid="feedback-prompt">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-sm font-semibold text-ink">Bạn thấy trải nghiệm vừa rồi thế nào?</p>
        <div className="flex" role="radiogroup" aria-label="Số sao" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={rating === v}
              aria-label={`${v} sao: ${RATING_LABEL[v]}`}
              onMouseEnter={() => setHover(v)}
              onFocus={() => setHover(v)}
              onBlur={() => setHover(0)}
              onClick={() => pick(v)}
              className="rounded p-0.5 transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-brand"
              data-testid={`feedback-star-${v}`}
            >
              <Star
                className={`size-6 ${v <= shown ? "fill-amber-400 text-amber-500" : "text-ink-muted/50"}`}
                aria-hidden
              />
            </button>
          ))}
        </div>
        {shown > 0 && <span className="text-xs text-ink-muted">{RATING_LABEL[shown]}</span>}
      </div>

      {rating > 0 && (
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5" aria-label="Điều bạn muốn nói thêm">
            {tagOptions.map((t) => {
              const on = tags.includes(t.code);
              return (
                <button
                  key={t.code}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(t.code)}
                  className={`rounded-full border px-3 py-1 text-xs transition ${
                    on ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink hover:border-brand/50"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value.slice(0, 1000))}
            rows={2}
            placeholder={rating <= 3 ? "Điều gì làm bạn chưa hài lòng? (không bắt buộc)" : "Bạn thích điều gì nhất? (không bắt buộc)"}
            className="w-full resize-none rounded-full border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand/50"
            aria-label="Nhận xét"
            data-testid="feedback-comment"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className={`flex items-center gap-2 text-xs ${comment.trim() ? "text-ink" : "text-ink-muted/60"}`}>
              <input
                type="checkbox"
                checked={allowQuote && !!comment.trim()}
                disabled={!comment.trim()}
                onChange={(e) => setAllowQuote(e.target.checked)}
              />
              Cho phép Aurora trích dẫn nhận xét này (không kèm tên, email)
            </label>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={state === "sending"}
              className="rounded-full bg-mint px-4 py-1.5 text-sm font-bold text-brand hover:bg-mint-hover disabled:opacity-50"
              data-testid="feedback-submit"
            >
              {state === "sending" ? "Đang gửi..." : "Gửi đánh giá"}
            </button>
          </div>
          {error && (
            <p className="text-xs text-rose-700" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

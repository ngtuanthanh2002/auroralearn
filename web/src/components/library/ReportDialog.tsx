"use client";

import { Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api/client";

/** Giới hạn khớp ReportBody của server (routers/songs.py). */
const MIN_REASON = 20;

/**
 * Báo vi phạm bản quyền cho một bài trong thư viện chung (POST /songs/{id}/report). Không cần đăng nhập.
 * Quản trị viên xử lý ở trang Quản trị; người báo nhận kết quả qua email.
 */
export function ReportDialog({ songId, songTitle, onClose }: { songId: string; songTitle: string; onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const firstField = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    firstField.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tooShort = reason.trim().length < MIN_REASON;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tooShort || name.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/songs/${encodeURIComponent(songId)}/report`, {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), email: email.trim(), reason: reason.trim(), evidenceUrl: evidence.trim() || null }),
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const field = "rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm outline-none focus:border-brand/50";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        className="card relative max-h-[90vh] w-full max-w-lg overflow-y-auto p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" onClick={onClose} className="absolute right-3 top-3 rounded-md p-1 text-ink-muted hover:bg-surface-2" aria-label="Đóng">
          <X className="size-4" aria-hidden />
        </button>
        <h2 id="report-title" className="font-display text-xl text-ink">Báo vi phạm bản quyền</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Bài: <strong className="text-ink">{songTitle}</strong>. Quản trị viên sẽ xem xét và báo kết quả qua email của bạn. Xem{" "}
          <Link href="/dieu-khoan#bao-vi-pham" target="_blank" className="font-semibold text-brand underline">
            quy trình xử lý
          </Link>
          .
        </p>
        {done ? (
          <p className="mt-5 rounded-xl border border-emerald-300/40 bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="report-done">
            <Check className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
            Đã gửi báo cáo. Cảm ơn bạn, kết quả xử lý sẽ được gửi tới {email.trim()}.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-ink-muted">Họ tên</span>
              <input ref={firstField} required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={field} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-ink-muted">Email nhận kết quả</span>
              <input required type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-ink-muted">Tác phẩm bị vi phạm và lý do</span>
              <textarea
                required
                rows={4}
                maxLength={4000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ví dụ: bản phối này là tác phẩm của tôi, phát hành năm..., chưa cho phép đăng lại."
                className={field}
              />
              {reason.length > 0 && tooShort && <span className="text-xs text-ink-muted">Mô tả ít nhất {MIN_REASON} ký tự.</span>}
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-ink-muted">Đường dẫn bản gốc hoặc bằng chứng (tùy chọn)</span>
              <input type="url" maxLength={1000} placeholder="https://" value={evidence} onChange={(e) => setEvidence(e.target.value)} className={field} />
            </label>
            {error && <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            <button type="submit" disabled={busy || tooShort} className="rounded-full bg-mint py-2.5 text-sm font-bold text-brand hover:bg-mint-hover disabled:opacity-40">
              {busy ? "Đang gửi…" : "Gửi báo cáo"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

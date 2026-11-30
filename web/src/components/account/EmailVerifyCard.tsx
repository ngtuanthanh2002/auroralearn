"use client";

import { MailCheck, MailWarning } from "lucide-react";
import { useState } from "react";
import { sendVerification } from "@/lib/api/account";
import { useAuth } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";

/** Nhắc xác minh email. Không chặn gì cả: chưa xác minh vẫn dùng được mọi tính năng. */
export function EmailVerifyCard() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user || user.emailVerified) return null;

  async function send() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await sendVerification();
      setMessage(res.message);
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card mt-6 border-amber-300 bg-amber-50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <MailWarning className="mt-0.5 size-5 shrink-0 text-amber-700" aria-hidden />
          <div>
            <h2 className="font-display text-lg text-ink">Email chưa được xác minh</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              Xác minh <strong className="text-ink">{user.email}</strong> để lấy lại được mật khẩu khi quên, và nhận
              thông báo khi giáo viên giao bài. Mở thư và bấm liên kết trong đó.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={send}
          disabled={busy}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover disabled:opacity-60"
        >
          <MailCheck className="size-4" aria-hidden />
          {busy ? "Đang gửi..." : "Gửi lại liên kết"}
        </button>
      </div>
      {message && <p className="mt-3 text-sm text-mint-ink">{message}</p>}
      {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}
    </section>
  );
}

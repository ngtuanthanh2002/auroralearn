"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { forgotPassword } from "@/lib/api/account";
import { ApiError } from "@/lib/api/client";

export default function ForgotPasswordClient() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await forgotPassword(email.trim());
      setSent(true);
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-lg px-5 py-14">
      <div className="card p-7">
        {sent ? (
          <>
            <div className="flex items-start gap-3">
              <MailCheck className="mt-0.5 size-6 shrink-0 text-mint-ink" aria-hidden />
              <div>
                <h1 className="font-display text-2xl text-ink">Đã gửi liên kết</h1>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  Nếu <strong className="text-ink">{email}</strong> có trong hệ thống, liên kết đặt lại mật khẩu đã
                  được gửi tới hộp thư đó. Liên kết dùng được một lần và hết hạn sau 60 phút.
                </p>
                <p className="mt-2 text-sm text-ink-muted">
                  Không thấy thư thì kiểm tra thư mục spam hoặc quảng cáo.
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/login" className="rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover">
                Về trang đăng nhập
              </Link>
              <button
                type="button"
                onClick={() => setSent(false)}
                className="rounded-full border border-line px-4 py-2.5 text-sm text-ink hover:bg-surface-2"
              >
                Gửi lại
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 className="font-display text-2xl text-ink">Quên mật khẩu</h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Nhập email bạn dùng để đăng nhập. Chúng tôi gửi một liên kết để bạn đặt mật khẩu mới.
            </p>
            <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
              <label className="flex flex-col gap-2 text-sm">
                <span className="text-ink">Email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="rounded-full border border-line bg-surface px-3.5 py-2.5 text-ink outline-none transition focus:border-brand/70"
                />
              </label>
              {error && (
                <p className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
              )}
              <button
                type="submit"
                disabled={busy || email.trim().length === 0}
                className="mt-1 rounded-full bg-brand py-3.5 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
              >
                {busy ? "Đang gửi..." : "Gửi liên kết đặt lại"}
              </button>
            </form>
            <p className="mt-5 text-sm text-ink-muted">
              Nhớ ra rồi?{" "}
              <Link href="/login" className="font-semibold text-brand hover:underline">
                Đăng nhập
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

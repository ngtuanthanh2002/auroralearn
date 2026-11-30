"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { resetPassword } from "@/lib/api/account";
import { applySession, type AuthUser } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";

const MIN_LENGTH = 8;
const TOKEN_KEY = "pianoai.resetToken";

/**
 * Lấy token từ liên kết trong thư rồi xóa khỏi thanh địa chỉ: để trên URL thì token còn trong lịch sử trình duyệt (máy
 * dùng chung) tới khi được dùng. Giữ tạm trong sessionStorage (mất khi đóng thẻ) để tải lại trang vẫn đặt được mật khẩu.
 */
function readToken(): string {
  const fromUrl = new URLSearchParams(window.location.search).get("token");
  try {
    if (fromUrl) sessionStorage.setItem(TOKEN_KEY, fromUrl);
    return fromUrl ?? sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return fromUrl ?? "";
  }
}

export default function ResetPasswordClient() {
  const router = useRouter();
  const [token] = useState(readToken);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (window.location.search.includes("token=")) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_LENGTH) {
      setError(`Mật khẩu cần ít nhất ${MIN_LENGTH} ký tự.`);
      return;
    }
    if (password !== confirm) {
      setError("Hai ô mật khẩu chưa giống nhau.");
      return;
    }
    setBusy(true);
    try {
      const res = await resetPassword(token, password);
      // Server trả token mới nên đăng nhập luôn, người dùng không phải gõ lại mật khẩu vừa đặt.
      applySession(res.accessToken, res.user as AuthUser);
      try {
        sessionStorage.removeItem(TOKEN_KEY);
      } catch {
        /* sessionStorage bị chặn */
      }
      setDone(true);
      setTimeout(() => router.push("/progress"), 1200);
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "rounded-lg border border-line bg-surface px-3.5 py-2.5 text-ink outline-none transition focus:border-brand/70";

  return (
    <div className="mx-auto w-full max-w-lg px-5 py-14">
      <div className="card p-7">
        {!token ? (
          <div className="flex items-start gap-3">
            <CircleAlert className="mt-0.5 size-6 shrink-0 text-amber-600" aria-hidden />
            <div>
              <h1 className="font-display text-2xl text-ink">Liên kết không hợp lệ</h1>
              <p className="mt-2 text-sm text-ink-muted">
                Địa chỉ này thiếu mã đặt lại. Hãy mở đúng liên kết trong thư, hoặc yêu cầu gửi lại.
              </p>
              <Link
                href="/forgot-password"
                className="mt-5 inline-block rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover"
              >
                Yêu cầu liên kết mới
              </Link>
            </div>
          </div>
        ) : done ? (
          <div className="flex items-start gap-3">
            <CircleCheck className="mt-0.5 size-6 shrink-0 text-mint-ink" aria-hidden />
            <div>
              <h1 className="font-display text-2xl text-ink">Đã đổi mật khẩu</h1>
              <p className="mt-2 text-sm text-ink-muted">
                Bạn đã được đăng nhập trên thiết bị này. Các thiết bị khác đã bị đăng xuất.
              </p>
            </div>
          </div>
        ) : (
          <>
            <h1 className="font-display text-2xl text-ink">Đặt mật khẩu mới</h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Sau khi đổi, mọi thiết bị đang đăng nhập bằng mật khẩu cũ sẽ bị đăng xuất.
            </p>
            <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
              <label className="flex flex-col gap-2 text-sm">
                <span className="text-ink">
                  Mật khẩu mới <span className="text-ink-muted">(ít nhất {MIN_LENGTH} ký tự)</span>
                </span>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-2 text-sm">
                <span className="text-ink">Nhập lại mật khẩu mới</span>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className={inputClass}
                />
              </label>
              {error && (
                <p className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
              )}
              <button
                type="submit"
                disabled={busy}
                className="mt-1 rounded-full bg-brand py-3.5 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
              >
                {busy ? "Đang lưu..." : "Đặt mật khẩu mới"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

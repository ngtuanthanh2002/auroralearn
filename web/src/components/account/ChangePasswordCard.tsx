"use client";

import { KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/lib/api/auth";
import { apiFetch, ApiError, setToken } from "@/lib/api/client";
import { toast } from "@/lib/state/toastStore";

/** Đổi mật khẩu: server thu hồi mọi token cũ và trả token mới cho thiết bị đang dùng. */
export function ChangePasswordCard() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const inputClass = "rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition focus:border-brand/70";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (next.length < 8) {
      setMessage({ kind: "error", text: "Mật khẩu mới cần ít nhất 8 ký tự." });
      toast.error("Mật khẩu mới cần ít nhất 8 ký tự.");
      return;
    }
    if (next !== again) {
      setMessage({ kind: "error", text: "Hai ô mật khẩu mới chưa khớp nhau." });
      toast.error("Hai ô mật khẩu mới chưa khớp nhau.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ accessToken: string }>("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      setToken(res.accessToken); // các thiết bị khác bị đăng xuất, thiết bị này dùng token mới
      setCurrent("");
      setNext("");
      setAgain("");
      setMessage({ kind: "ok", text: "Đã đổi mật khẩu. Các thiết bị khác cần đăng nhập lại." });
      toast.success("Đã đổi mật khẩu. Các thiết bị khác cần đăng nhập lại.");
    } catch (err) {
      const text = err instanceof ApiError ? err.message : String(err);
      setMessage({ kind: "error", text });
      toast.error(`Không đổi được mật khẩu: ${text}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card p-5">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left">
        <span className="font-display text-lg text-ink">
          <KeyRound className="mr-2 inline-block size-4 align-[-0.15em] text-brand" aria-hidden />
          Đổi mật khẩu
        </span>
        <span className="text-xs text-ink-muted">{open ? "Thu gọn" : "Mở"}</span>
      </button>
      {open && user?.googleLinked && (
        <p className="mt-3 text-sm text-ink-muted">Tài khoản đăng nhập bằng Google chưa đặt mật khẩu thì dùng mục Quên mật khẩu ở trang đăng nhập để tạo mật khẩu.</p>
      )}
      {open && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-muted">Mật khẩu hiện tại</span>
            <input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-muted">Mật khẩu mới</span>
            <input type="password" required autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-muted">Nhập lại mật khẩu mới</span>
            <input type="password" required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={inputClass} />
          </label>
          <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-mint px-4 py-2 text-sm font-bold text-brand transition hover:bg-mint-hover disabled:opacity-50"
            >
              {busy ? "Đang đổi…" : "Đổi mật khẩu"}
            </button>
            {message && <span className={`text-sm ${message.kind === "ok" ? "text-emerald-700" : "text-rose-700"}`}>{message.text}</span>}
          </div>
        </form>
      )}
    </section>
  );
}

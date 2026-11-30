"use client";

import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { verifyEmail } from "@/lib/api/account";
import { ApiError } from "@/lib/api/client";

type State = { kind: "checking" } | { kind: "ok"; email: string } | { kind: "error"; message: string };

export default function VerifyEmailClient() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get("token") ?? "");
  const [state, setState] = useState<State>(() =>
    token ? { kind: "checking" } : { kind: "error", message: "Địa chỉ này thiếu mã xác minh." },
  );

  useEffect(() => {
    if (!token) return;
    // Token dùng một lần: xóa khỏi thanh địa chỉ để không nằm lại trong lịch sử trình duyệt.
    window.history.replaceState(null, "", window.location.pathname);
    verifyEmail(token)
      .then((r) => setState({ kind: "ok", email: r.email }))
      .catch((e: unknown) =>
        setState({ kind: "error", message: e instanceof ApiError ? e.message : String(e) }),
      );
  }, [token]);

  return (
    <div className="mx-auto w-full max-w-lg px-5 py-14">
      <div className="card p-7">
        {state.kind === "checking" && (
          <div className="flex items-start gap-3">
            <LoaderCircle className="mt-0.5 size-6 shrink-0 animate-spin text-brand" aria-hidden />
            <div>
              <h1 className="font-display text-2xl text-ink">Đang xác minh</h1>
              <p className="mt-2 text-sm text-ink-muted">Chờ một chút.</p>
            </div>
          </div>
        )}
        {state.kind === "ok" && (
          <div className="flex items-start gap-3">
            <CircleCheck className="mt-0.5 size-6 shrink-0 text-mint-ink" aria-hidden />
            <div>
              <h1 className="font-display text-2xl text-ink">Đã xác minh email</h1>
              <p className="mt-2 text-sm text-ink-muted">
                Địa chỉ <strong className="text-ink">{state.email}</strong> đã được xác minh. Từ giờ bạn lấy lại được
                mật khẩu khi quên, và nhận được thông báo khi giáo viên giao bài.
              </p>
            </div>
          </div>
        )}
        {state.kind === "error" && (
          <div className="flex items-start gap-3">
            <CircleAlert className="mt-0.5 size-6 shrink-0 text-amber-600" aria-hidden />
            <div>
              <h1 className="font-display text-2xl text-ink">Không xác minh được</h1>
              <p className="mt-2 text-sm text-ink-muted">{state.message}</p>
              <p className="mt-2 text-sm text-ink-muted">
                Mở trang Tiến độ khi đã đăng nhập để yêu cầu gửi lại liên kết mới.
              </p>
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/progress" className="rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover">
            Tiến độ của tôi
          </Link>
          <Link href="/library" className="rounded-full border border-line px-4 py-2.5 text-sm text-ink hover:bg-surface-2">
            Thư viện bài
          </Link>
        </div>
      </div>
    </div>
  );
}

"use client";

import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useEffect } from "react";
import { useToastStore, type Toast } from "@/lib/state/toastStore";

/**
 * Khung hiện thông báo nổi, đặt một lần ở layout gốc. Xem `lib/state/toastStore.ts` để biết cách gọi.
 *
 * Trợ năng: vùng chứa là `aria-live` nên trình đọc màn hình đọc thông báo mới mà không cần chuyển tiêu điểm;
 * lỗi dùng `assertive` (cắt ngang) vì người dùng cần biết ngay, còn lại `polite`.
 */
export function ToastHost() {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end">
      <div aria-live="assertive" className="contents">
        {toasts
          .filter((t) => t.kind === "error")
          .map((t) => (
            <ToastCard key={t.id} toast={t} />
          ))}
      </div>
      <div aria-live="polite" className="contents">
        {toasts
          .filter((t) => t.kind !== "error")
          .map((t) => (
            <ToastCard key={t.id} toast={t} />
          ))}
      </div>
    </div>
  );
}

const STYLE = {
  success: { box: "border-mint bg-white text-ink", icon: "text-mint-ink", Icon: CircleCheck },
  error: { box: "border-rose-300 bg-rose-50 text-rose-800", icon: "text-rose-600", Icon: CircleAlert },
  info: { box: "border-line bg-white text-ink", icon: "text-brand", Icon: Info },
} as const;

function ToastCard({ toast }: { toast: Toast }) {
  const dismiss = useToastStore((s) => s.dismiss);
  const { box, icon, Icon } = STYLE[toast.kind];

  useEffect(() => {
    if (!toast.duration) return;
    const timer = setTimeout(() => dismiss(toast.id), toast.duration);
    return () => clearTimeout(timer);
  }, [toast.id, toast.duration, dismiss]);

  return (
    <div
      role={toast.kind === "error" ? "alert" : "status"}
      className={`pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lg ${box}`}
    >
      <Icon className={`mt-0.5 size-4 shrink-0 ${icon}`} aria-hidden />
      <p className="flex-1 whitespace-pre-line">{toast.message}</p>
      <button
        type="button"
        onClick={() => dismiss(toast.id)}
        aria-label="Đóng thông báo"
        className="-mr-1 -mt-1 rounded-lg p-1 text-current opacity-60 transition hover:opacity-100"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

"use client";

import dynamic from "next/dynamic";

/** Trang đọc token trên địa chỉ ngay khi dựng state nên chỉ chạy ở trình duyệt. */
const ResetPasswordClient = dynamic(() => import("./ResetPasswordClient"), {
  ssr: false,
  loading: () => <div className="mx-auto my-14 h-72 w-full max-w-lg animate-pulse rounded-2xl bg-surface-2" />,
});

export function ResetPasswordLoader() {
  return <ResetPasswordClient />;
}

"use client";

import dynamic from "next/dynamic";

/** Trang đọc token trên địa chỉ ngay khi dựng state nên chỉ chạy ở trình duyệt. */
const VerifyEmailClient = dynamic(() => import("./VerifyEmailClient"), {
  ssr: false,
  loading: () => <div className="mx-auto my-14 h-52 w-full max-w-lg animate-pulse rounded-2xl bg-surface-2" />,
});

export function VerifyEmailLoader() {
  return <VerifyEmailClient />;
}

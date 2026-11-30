"use client";

import dynamic from "next/dynamic";

/** Trang đọc tham số trên địa chỉ ngay khi dựng state nên chỉ chạy ở trình duyệt. */
const BillingResultClient = dynamic(() => import("./BillingResultClient"), {
  ssr: false,
  loading: () => <div className="mx-auto my-12 h-64 w-full max-w-2xl animate-pulse rounded-2xl bg-surface-2" />,
});

export function BillingResultLoader() {
  return <BillingResultClient />;
}

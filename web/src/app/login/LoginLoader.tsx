"use client";

import dynamic from "next/dynamic";

/**
 * Trang đăng nhập đọc `?tab=register` ngay khi dựng state. Nếu dựng cả ở máy chủ thì HTML máy chủ
 * (luôn là tab Đăng nhập) khác HTML trình duyệt dựng lại, React báo lỗi hydration số 418.
 * Cho chạy hẳn ở trình duyệt là hết, và trang đăng nhập không cần dựng sẵn để tìm kiếm.
 */
const LoginClient = dynamic(() => import("./LoginClient"), {
  ssr: false,
  loading: () => <div className="min-h-dvh w-full animate-pulse bg-surface-2" />,
});

export function LoginLoader() {
  return <LoginClient />;
}

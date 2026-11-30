"use client";

import dynamic from "next/dynamic";
import { PageLoading } from "@/components/layout/PageLoading";

/**
 * Chỉ dựng ở trình duyệt: trang đọc người đăng nhập từ localStorage (`useAuth`), dựng ở máy chủ thì lượt đầu luôn là
 * "chưa đăng nhập" nên người đã đăng nhập thấy chớp màn "cần đăng nhập" / "chỉ dành cho quản trị" rồi mới vào trang.
 */
const ClassDetailClient = dynamic(() => import("./ClassDetailClient"), {
  ssr: false,
  loading: () => <PageLoading kicker="Lớp tôi dạy" title="Đang tải..." />,
});

export function ClassDetailLoader({ classId }: { classId: string }) {
  return <ClassDetailClient classId={classId} />;
}

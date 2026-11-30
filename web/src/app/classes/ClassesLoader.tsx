"use client";

import dynamic from "next/dynamic";
import { PageLoading } from "@/components/layout/PageLoading";
import { PAGE_HERO } from "@/lib/pageHeroes";

/**
 * Chỉ dựng ở trình duyệt: trang đọc người đăng nhập từ localStorage (`useAuth`), dựng ở máy chủ thì lượt đầu luôn là
 * "chưa đăng nhập" nên người đã đăng nhập thấy chớp màn "cần đăng nhập" / "chỉ dành cho quản trị" rồi mới vào trang.
 */
const ClassesClient = dynamic(() => import("./ClassesClient"), {
  ssr: false,
  loading: () => <PageLoading {...PAGE_HERO.classes} />,
});

export function ClassesLoader() {
  return <ClassesClient />;
}

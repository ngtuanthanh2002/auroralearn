import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { LoginLoader } from "./LoginLoader";

export const metadata: Metadata = pageMetadata({
  title: "Đăng nhập | Aurora",
  description:
    "Đăng nhập hoặc tạo tài khoản Aurora miễn phí để lưu tiến độ luyện đàn, nhận gợi ý theo điểm yếu và vào lớp giáo viên mở.",
  path: "/login",
});

/**
 * Trang xác thực đứng riêng, KHÔNG dùng thanh menu và chân trang chung: trước đây có hai logo trên cùng một màn hình
 * (menu + khối giới thiệu) và nút "Đăng nhập" trên menu thừa khi đang ở chính trang đăng nhập (khách báo 19.09.26).
 */
export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col">
      <LoginLoader />
    </main>
  );
}

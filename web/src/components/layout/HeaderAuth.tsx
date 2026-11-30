"use client";

import { Crown } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { logout, useAuth } from "@/lib/api/auth";
import { AUTH_EXPIRED_EVENT } from "@/lib/api/client";
import { toast } from "@/lib/state/toastStore";

export function HeaderAuth() {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // Phiên hết hạn giữa chừng (server trả 401): đưa về trang đăng nhập, giữ đường quay lại.
  useEffect(() => {
    const onExpired = () => {
      toast.error("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
      const next = pathname && pathname !== "/login" ? `?next=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${next}`);
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, [pathname, router]);

  // Header nền tối (theo mẫu MelodyMentor): nút chính pill mint ở vị trí "Get Started" của mẫu, chữ phụ màu trắng.
  if (!user) {
    return (
      <Link href="/login" className="btn-pill btn-mint px-4 py-2 sm:px-5">
        Đăng nhập
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {user.isAdmin ? (
        // Admin: email là lối vào trang quản trị, khỏi phải nhớ đường dẫn /admin.
        <Link
          href="/admin"
          className="hidden max-w-48 items-center gap-1 truncate whitespace-nowrap text-sm text-white/85 transition hover:text-white sm:inline-flex"
          title={`${user.email} - mở trang quản trị`}
        >
          <Crown className="size-4 shrink-0 text-mint" aria-label="Quản trị viên" />
          {/* Màn hình vừa: chỉ còn biểu tượng, email hiện từ 1536px để menu không bị chật */}
          <span className="hidden truncate 2xl:inline">{user.email}</span>
        </Link>
      ) : (
        <span className="hidden max-w-48 truncate whitespace-nowrap text-sm text-white/85 2xl:inline" title={user.email}>
          {user.email}
        </span>
      )}
      <button
        onClick={() => {
          logout();
          toast.success("Đã đăng xuất.");
          // Rời trang cần đăng nhập, tránh đứng lại ở trang hiện lỗi 401.
          if (pathname && ["/upload", "/progress", "/editor"].some((p) => pathname.startsWith(p))) router.push("/");
        }}
        className="btn-pill btn-outline-light px-4 py-2"
      >
        Đăng xuất
      </button>
    </div>
  );
}

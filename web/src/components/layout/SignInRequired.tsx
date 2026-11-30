import { LockKeyhole } from "lucide-react";
import Link from "next/link";
import { PageHero } from "./PageHero";

/**
 * Trang công cụ khi chưa đăng nhập (hoặc không đủ quyền): cùng dải tiêu đề với lúc đã đăng nhập, bên dưới là một thẻ
 * gọn giải thích vì sao cần tài khoản. Trước 2026-10-25 mỗi trang tự vẽ một kiểu (tiêu đề to căn giữa trên nền sáng),
 * khác hẳn lúc đã đăng nhập.
 */
export function SignInRequired({
  title,
  subtitle,
  reason,
  next,
  adminOnly = false,
}: {
  title: string;
  subtitle?: string;
  /** Câu giải thích trong thẻ: đăng nhập để làm được gì. */
  reason: string;
  /** Trang quay lại sau khi đăng nhập. */
  next: string;
  /** Trang chỉ dành cho quản trị viên: không mời tạo tài khoản. */
  adminOnly?: boolean;
}) {
  const nextParam = encodeURIComponent(next);
  return (
    <>
      <PageHero title={title} subtitle={subtitle} />
      <div className="mx-auto w-full max-w-7xl px-5 py-12 md:py-16">
        <div className="card relative flex max-w-2xl flex-col gap-6 overflow-hidden p-6 sm:flex-row sm:items-center md:p-8" data-reveal="fade-up">
          <div aria-hidden className="blob -right-16 -top-20 size-56 [--blob:rgba(255,122,26,0.14)]" />
          <span className="icon-circle icon-flame relative shrink-0">
            <LockKeyhole className="size-6" aria-hidden />
          </span>
          <div className="relative min-w-0 flex-1">
            <p className="font-display text-lg font-bold text-ink">{adminOnly ? "Khu này chỉ dành cho quản trị viên" : "Đăng nhập cái là vào liền"}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{reason}</p>
          </div>
          <div className="relative flex shrink-0 flex-wrap gap-2">
            {adminOnly ? (
              <Link href="/" className="btn-pill btn-outline">
                Về trang chủ
              </Link>
            ) : (
              <>
                <Link href={`/login?next=${nextParam}`} className="btn-pill btn-mint">
                  Đăng nhập
                </Link>
                <Link href={`/login?tab=register&next=${nextParam}`} className="btn-pill btn-outline">
                  Tạo tài khoản
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

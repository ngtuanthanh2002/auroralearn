import Link from "next/link";
import { AuroraWordmark } from "@/components/brand/AuroraLogo";
import { HeaderAuth } from "./HeaderAuth";
import { MobileMenu } from "./MobileMenu";
import { GameNavLink, NavLinks } from "./NavLinks";

/**
 * Header theo mẫu MelodyMentor (khách gửi 2026-10-22, số đo ở docs/19.09.26.md mục 20.2): nền tối, logo
 * trắng, menu chữ trắng 15-16 px đậm, nút chính dạng pill mint bên phải. Header chỉ còn MỘT tầng.
 *
 * - Liên hệ + mạng xã hội CHỈ nằm ở footer (user 2026-10-25: tầng liên hệ trên header lặp lại footer).
 * - `overlay`: trang chủ đặt header trong suốt đè lên ảnh hero như mẫu; các trang khác nền navy đặc và dính trên cùng
 *   (mẫu không sticky, nhưng trang luyện tập của Aurora dài nên giữ sticky).
 * - Trạng thái mục đang mở nằm trong `NavLinks` (client).
 */
export function AppHeader({ overlay = false }: { overlay?: boolean }) {
  return (
    <header
      className={
        overlay
          ? "absolute inset-x-0 top-0 z-40 text-white"
          : "sticky top-0 z-40 border-b border-white/10 bg-stage/90 text-white shadow-[0_12px_40px_-20px_rgba(5,10,36,0.9)] backdrop-blur-md"
      }
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:h-18 sm:gap-6 sm:px-5">
        <div className="flex shrink-0 items-center gap-3 sm:gap-5">
          <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Aurora, về trang chủ">
            {/* Logo do khách cung cấp (logo/SVG.svg): chữ AURORA trên dãy phím; bản trắng + mint cho nền tối */}
            <AuroraWordmark className="h-9 w-auto sm:h-11" wordColor="#ffffff" keyColor="#17e0bc" />
            <span className="sr-only">Aurora</span>
          </Link>
          <GameNavLink />
        </div>
        {/* Menu đầy đủ từ 1280 px (tài khoản admin có thêm "Quản trị"; hẹp hơn thì chữ xuống dòng, khách báo 19.09). */}
        <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Menu chính">
          <NavLinks variant="bar" />
        </nav>
        <div className="flex items-center gap-2">
          <HeaderAuth />
          <MobileMenu />
        </div>
      </div>
      {/* Vạch chuyển sắc mint -> cam dưới header (điểm nhấn GenZ, tĩnh nên không tốn tài nguyên) */}
      {!overlay && <div aria-hidden className="h-px bg-linear-to-r from-transparent via-mint/70 to-flame/70" />}
    </header>
  );
}

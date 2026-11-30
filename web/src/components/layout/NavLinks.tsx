"use client";

import { Crown } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { useAuth } from "@/lib/api/auth";

/**
 * Menu chính kèm trạng thái "đang ở mục này" (khách yêu cầu 2026-10-22: "bấm vào 1 mục bất kỳ em muốn hắn được
 * highlight lên để họ biết mình đã bấm vào đó, đang ở mục đó").
 *
 * - Mục đang mở: xác định bằng `usePathname()` và bảng tiền tố `match` (trang Học bài, Sửa bài thuộc "Thư viện bài";
 *   trang Lớp tôi dạy thuộc "Lớp học"...). Hiển thị chữ mint + gạch mint dưới chữ (mẫu MelodyMentor chỉ đổi màu chữ;
 *   thêm gạch để người mù màu vẫn phân biệt được) và `aria-current="page"` cho trình đọc màn hình.
 * - Mục vừa bấm: `useLinkStatus()` của Next báo `pending` trong lúc trang mới đang tải (trang Thư viện, Học bài tải
 *   dữ liệu nên có thể mất vài giây trên mạng chậm) -> tô ngay để người dùng biết cú bấm đã được nhận.
 * - Mục "Quản trị" chỉ hiện với admin (cần client vì header dựng ở máy chủ không biết ai đang đăng nhập).
 * - Mục "Dành cho trung tâm" (khách 2026-11-22: "Lớp học nên để 1 góc tách biệt để phân biệt khách lẻ với khách doanh
 *   nghiệp") vẽ dạng nút viền đứng cuối menu, dẫn tới trang giới thiệu gói Education kèm lối vào lớp; các trang lớp
 *   học (/classes, /teach) tính là đang ở mục này. Menu gập đặt nó dưới một vạch ngăn.
 */
export interface NavItem {
  href: string;
  label: string;
  /** Các tiền tố đường dẫn cũng tính là đang ở mục này (ngoài chính `href`). */
  match?: string[];
  adminOnly?: boolean;
  /** Vẽ dạng nút viền tách khỏi các mục thường (nhóm khách doanh nghiệp). */
  pill?: boolean;
}

export const NAV: NavItem[] = [
  { href: "/co-ban", label: "Học cơ bản" },
  { href: "/play", label: "Chơi tự do" },
  { href: "/library", label: "Thư viện bài", match: ["/learn", "/editor"] },
  { href: "/upload", label: "Thêm bài hát" },
  { href: "/progress", label: "Tiến độ" },
  { href: "/pricing", label: "Bảng giá", match: ["/billing"] },
  { href: "/admin", label: "Quản trị", adminOnly: true },
  { href: "/trung-tam", label: "Dành cho trung tâm", match: ["/classes", "/teach"], pill: true },
];

export function isNavActive(pathname: string | null, item: NavItem): boolean {
  if (!pathname) return false;
  const prefixes = [item.href, ...(item.match ?? [])];
  return prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** Nhãn bên trong <Link>: chỉ ở đây mới gọi được useLinkStatus (hook đọc Link cha gần nhất). */
function NavLabel({
  label,
  active,
  variant,
  adminOnly,
  highlight,
  pill,
}: {
  label: string;
  active: boolean;
  variant: "bar" | "menu";
  adminOnly?: boolean;
  highlight?: boolean;
  pill?: boolean;
}) {
  const { pending } = useLinkStatus();
  const lit = active || pending;
  // Nút viền: màu viền và chữ đã báo trạng thái, không cần gạch dưới.
  if (variant === "menu" || pill) {
    return (
      <span className="flex items-center gap-2">
        {adminOnly && <Crown className="size-4 shrink-0" aria-hidden />}
        {label}
      </span>
    );
  }
  return (
    <span className={`relative inline-flex items-center gap-1.5 py-1 ${highlight ? "nav-highlight" : ""}`}>
      {adminOnly && <Crown className="size-4 shrink-0" aria-hidden />}
      {label}
      {/* Chấm sáng dưới chữ: mục đang mở thì đứng yên, mục vừa bấm thì nhấp nháy trong lúc chờ trang mới */}
      <span
        aria-hidden
        className={`absolute -bottom-1 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-flame transition-transform duration-200 ${
          lit ? "scale-100" : "scale-0"
        } ${pending && !active ? "animate-pulse" : ""}`}
      />
    </span>
  );
}

export function NavLinks({ variant, onNavigate }: { variant: "bar" | "menu"; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const items = NAV.filter((item) => !item.adminOnly || user?.isAdmin);

  return (
    <>
      {items.map((item) => {
        const active = isNavActive(pathname, item);
        const cls = item.pill
          ? variant === "bar"
            ? `ml-3 whitespace-nowrap rounded-full border px-4 py-1.5 text-sm font-bold transition-colors ${
                active ? "border-flame bg-flame text-brand" : "border-flame/60 text-flame hover:bg-flame hover:text-brand"
              }`
            : `mt-1 rounded-xl border px-4 py-3 text-[15px] font-bold transition-colors ${
                active ? "border-flame bg-flame text-brand" : "border-flame/50 text-flame-ink hover:bg-flame-soft"
              }`
          : variant === "bar"
            ? `whitespace-nowrap rounded-full px-3 py-2 text-[15px] font-semibold transition-colors ${
                active ? "rotate-[-2deg] border-2 border-brand bg-sun text-brand shadow-[2px_2px_0_var(--mint)]" : "text-white/85 hover:bg-white/10 hover:text-white"
              }`
            : `rounded-xl px-4 py-3 text-[15px] font-semibold transition-colors ${
                active ? "border-2 border-brand bg-sun text-brand" : "text-ink hover:bg-grape-soft"
              }`;
        return (
          <Fragment key={item.href}>
            {item.pill && variant === "menu" && (
              <p className="mt-2 border-t border-line px-4 pb-0.5 pt-3 text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted">
                Khách doanh nghiệp
              </p>
            )}
            <Link
              href={item.href}
              className={cls}
              data-active={active ? "true" : undefined}
              data-pill={item.pill ? "true" : undefined}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
            >
              <NavLabel label={item.label} active={active} variant={variant} adminOnly={item.adminOnly} pill={item.pill} />
            </Link>
          </Fragment>
        );
      })}
    </>
  );
}

/**
 * Lối vào mini game, đặt ngay cạnh logo (khách 2026-11-08: "chữ minigame màu đỏ để qua góc trái bên cạnh chữ AURORA",
 * "bắt buộc đăng nhập mới hiện chữ minigame"). Hiện ở mọi cỡ màn hình, không nằm trong menu gập.
 * Từ 2026-11-30 hiện cả khi chưa đăng nhập (khách đổi ý: "cho hiện luôn khi chưa đăng nhập"); trang /game tự nhắc
 * đăng nhập để chơi (SignInRequired trong GameClient.tsx).
 * Luôn chữ đỏ nhấp nháy (khách 2026-11-07); đang ở trang game thì có thêm gạch mint như mọi mục đang mở.
 */
export function GameNavLink() {
  const pathname = usePathname();
  const active = pathname === "/game";
  return (
    <Link
      href="/game"
      className="shrink-0 whitespace-nowrap rounded-md py-2 text-sm font-semibold sm:text-[15px]"
      data-active={active ? "true" : undefined}
      aria-current={active ? "page" : undefined}
    >
      <NavLabel label="Mini game" active={active} variant="bar" highlight />
    </Link>
  );
}

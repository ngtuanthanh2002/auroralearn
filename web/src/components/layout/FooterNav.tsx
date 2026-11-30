"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { FOOTER_COLUMN, FOOTER_HEADING, FOOTER_HEADING_CELL, FOOTER_LIST, FOOTER_ROW } from "./footerStyles";

/**
 * Cột liên kết ở footer, tô mint liên kết của trang đang mở (giống menu chính).
 *
 * Khách 2026-11-22: "em bấm học cơ bản nó nhảy qua học cơ bản rồi nhưng mà nó vẫn tô đậm chữ Luyện tập". Chữ "Luyện
 * tập" là TÊN CỘT, trước đây mint đậm nên bị đọc nhầm thành mục đang chọn. Nay tên cột là chữ in hoa nhỏ màu xám nhạt
 * (không phải màu dùng cho trạng thái đang mở), còn liên kết của trang hiện tại mới tô mint kèm `aria-current`.
 */
export interface FooterColumn {
  title: string;
  links: { label: string; href: string }[];
}

/** Đường dẫn (bỏ query) có thuộc liên kết này không. "/login?tab=register" chỉ sáng khi đúng tab đó. */
export function isFooterLinkActive(pathname: string | null, search: string, href: string): boolean {
  if (!pathname) return false;
  const [path, query] = href.split("?");
  if (pathname !== path && !pathname.startsWith(path + "/")) return false;
  if (!query) return !search || !new URLSearchParams(search).has("tab");
  return new URLSearchParams(search).toString() === new URLSearchParams(query).toString();
}

const LINK = "transition-colors hover:text-white";

const subscribeSearch = (cb: () => void) => {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
};
/** Chuỗi query hiện tại; máy chủ và lúc hydrate đều coi là rỗng để HTML hai phía khớp nhau. */
const readSearch = () => window.location.search;
const readServerSearch = () => "";

export function FooterNav({ columns }: { columns: FooterColumn[] }) {
  const pathname = usePathname();
  const query = useSyncExternalStore(subscribeSearch, readSearch, readServerSearch);
  return (
    <>
      {columns.map((col, i) => (
        <nav key={col.title} aria-label={col.title} className={FOOTER_COLUMN} data-reveal="fade-up" data-reveal-delay={String(100 + i * 100)}>
          <h2 className={`${FOOTER_HEADING} ${FOOTER_HEADING_CELL}`}>{col.title}</h2>
          <ul className={FOOTER_LIST}>
            {col.links.map((l) => {
              const active = isFooterLinkActive(pathname, query, l.href);
              return (
                <li key={l.href} className={FOOTER_ROW}>
                  <Link
                    href={l.href}
                    aria-current={active ? "page" : undefined}
                    className={`${LINK} ${active ? "font-semibold text-mint" : "text-on-stage-muted"}`}
                  >
                    {l.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ))}
    </>
  );
}

import { ArrowUpRight, Clock, ExternalLink, Mail, MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { AuroraWordmark } from "@/components/brand/AuroraLogo";
import { Cassette, Vinyl } from "@/components/genz/Instruments";
import { Marquee } from "@/components/genz/motion";
import { FooterNav, type FooterColumn } from "@/components/layout/FooterNav";
import { FOOTER_COLUMN, FOOTER_HEADING, FOOTER_HEADING_CELL, FOOTER_LIST, FOOTER_ROW } from "@/components/layout/footerStyles";
import { ABOUT_AURORA, CONTACT, SOCIAL, telHref } from "@/lib/siteContact";

/**
 * Footer theo mẫu MelodyMentor: nền tối, cột giới thiệu, hai cột liên kết, cột liên hệ, dòng bản quyền.
 *
 * Bố cục (user 2026-10-25 báo "thừa khoảng trống"): trước đây cột giới thiệu chứa cả liên hệ và Facebook nên cao
 * 342 px trong khi các cột liên kết chỉ 116-176 px, để trống 226 px. Nay liên hệ + mạng xã hội là một cột riêng, ba
 * liên kết pháp lý xuống dòng bản quyền, các cột cao gần bằng nhau. Liên hệ lấy từ `lib/siteContact.ts`. Dòng ghi công
 * mẫu âm là bắt buộc theo giấy phép CC BY 3.0 của Salamander Grand Piano nên luôn giữ.
 *
 * Tên cột và trạng thái "đang ở trang này" của liên kết: xem `FooterNav.tsx` (khách 2026-11-22 nhầm tên cột mint đậm
 * là mục đang chọn).
 */
const COLUMNS: FooterColumn[] = [
  {
    title: "Luyện tập",
    links: [
      { label: "Học cơ bản", href: "/co-ban" },
      { label: "Chơi tự do", href: "/play" },
      { label: "Thư viện bài", href: "/library" },
      { label: "Thêm bài hát", href: "/upload" },
    ],
  },
  {
    title: "Tài khoản",
    links: [
      { label: "Bảng giá", href: "/pricing" },
      { label: "Dành cho trung tâm", href: "/trung-tam" },
      { label: "Tiến độ", href: "/progress" },
      { label: "Đăng nhập", href: "/login" },
      { label: "Tạo tài khoản", href: "/login?tab=register" },
    ],
  },
];

const LEGAL = [
  { label: "Điều khoản sử dụng", href: "/dieu-khoan" },
  { label: "Quyền với bài tải lên", href: "/dieu-khoan#quyen-cua-ban" },
  { label: "Báo vi phạm bản quyền", href: "/dieu-khoan#bao-vi-pham" },
];

/** Dùng chung cho phần trên và dòng bản quyền để các khối thẳng cột. Điện thoại: hai cột liên kết đứng cạnh nhau. */
const GRID = "grid-cols-2 md:grid-cols-[1.5fr_1fr_1fr_1.25fr]";

const HEADING = FOOTER_HEADING;
const LINK = "text-on-stage-muted transition-colors hover:text-white";

export function AppFooter() {
  const hasContact = CONTACT.email || CONTACT.phone || CONTACT.hours || CONTACT.address || SOCIAL.length > 0;
  return (
    <footer className="relative isolate mt-auto overflow-hidden bg-stage text-on-stage">
      {/* Nền: đốm sáng gradient tĩnh (không blur) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="blob -left-72 -top-40 size-[52rem] [--blob:rgba(47,75,216,0.3)]" />
        <div className="blob -bottom-72 -right-56 size-[44rem] [--blob:rgba(255,122,26,0.12)]" />
      </div>

      {/* Dải chữ chạy */}
      <div className="border-b border-white/10 bg-white/[0.03] py-4">
        {/* Chỉ hai câu tiếng Anh (user 2026-12-01). Lặp cặp câu 4 lần để một vòng dài hơn màn rộng nhất, chạy không hở. */}
        <Marquee
          items={Array.from({ length: 4 }, () => ["Learn the Beat, Feel the Heat", "Your song, your vibe"]).flat()}
          itemClassName="font-display text-xl font-extrabold uppercase tracking-tight text-white/80 md:text-2xl"
          separator={<span className="text-flame">✦</span>}
        />
      </div>

      {/* Lời mời lớn */}
      <div className="mx-auto max-w-7xl px-5">
        <div className="relative flex flex-col gap-8 border-b border-white/10 py-14 md:flex-row md:items-end md:justify-between md:py-20">
          <h2 className="max-w-4xl font-display text-[clamp(2rem,4.8vw,3.75rem)] font-extrabold leading-[1.05] tracking-[-0.03em] text-white" data-reveal="fade-up">
            Chạm phím đầu tiên, <span className="text-aurora font-serif font-semibold italic">phần còn lại</span> cứ để Aurora lo.
          </h2>
          <div className="flex items-center gap-5" data-reveal="fade-up" data-reveal-delay="200">
            <div aria-hidden className="hidden size-24 shrink-0 md:block">
              <Vinyl className="size-full" />
            </div>
            <Link href="/co-ban" className="btn-pill btn-flame group px-6 py-3.5 text-base">
              Học cơ bản miễn phí
              <ArrowUpRight className="size-5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </div>
          <div aria-hidden className="pointer-events-none absolute top-3 right-[36%] hidden w-24 rotate-[10deg] opacity-90 lg:block">
            <div className="bob [--bob-dur:7s] [--bob-r:-6deg] [--bob-y:10px]">
              <Cassette className="h-auto w-full" />
            </div>
          </div>
        </div>
      </div>

      <div className={`mx-auto grid max-w-7xl gap-x-10 gap-y-4 px-5 py-14 md:py-16 ${GRID}`}>
        <div className={`col-span-2 md:col-span-1 ${FOOTER_COLUMN}`} data-reveal="fade-up">
          <AuroraWordmark className="h-12 w-auto self-end" wordColor="#ffffff" keyColor="#17e0bc" />
          {/* Dòng chữ cao 28 px như các dòng liên kết (leading-7) để mỗi dòng giới thiệu ăn khớp với một dòng bên cạnh. */}
          <p className="max-w-sm text-sm leading-7 text-on-stage-muted max-md:mb-6">{ABOUT_AURORA}</p>
        </div>

        <FooterNav columns={COLUMNS} />

        {hasContact && (
          <div className={`col-span-2 md:col-span-1 ${FOOTER_COLUMN}`} data-reveal="fade-up" data-reveal-delay="300">
            <h2 className={`${HEADING} ${FOOTER_HEADING_CELL}`}>Liên hệ</h2>
            <ul className={FOOTER_LIST}>
              {CONTACT.email && (
                <li className={FOOTER_ROW}>
                  <a href={`mailto:${CONTACT.email}`} className={`inline-flex min-w-0 items-center gap-2 break-all ${LINK}`}>
                    <Mail className="size-4 shrink-0 text-mint" aria-hidden />
                    {CONTACT.email}
                  </a>
                </li>
              )}
              {CONTACT.phone && (
                <li className={FOOTER_ROW}>
                  <a href={telHref(CONTACT.phone)} className={`inline-flex items-center gap-2 ${LINK}`}>
                    <Phone className="size-4 shrink-0 text-mint" aria-hidden />
                    {CONTACT.phone}
                  </a>
                </li>
              )}
              {CONTACT.hours && (
                <li className={`${FOOTER_ROW} gap-2 text-on-stage-muted`}>
                  <Clock className="size-4 shrink-0 text-mint" aria-hidden />
                  Hỗ trợ {CONTACT.hours}
                </li>
              )}
              {CONTACT.address && (
                <li className="flex min-h-7 items-start gap-2 text-on-stage-muted">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-mint" aria-hidden />
                  {CONTACT.address}
                </li>
              )}
              {SOCIAL.map((x) => (
                // Mạng xã hội là một dòng như email, điện thoại: biểu tượng + chữ, chữ thẳng cột với các dòng trên.
                <li key={x.label} className={FOOTER_ROW}>
                  <a href={x.href} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-2 ${LINK}`}>
                    <ExternalLink className="size-4 shrink-0 text-mint" aria-hidden />
                    {x.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="border-t border-white/10 bg-stage/60">
        <div className={`mx-auto grid max-w-7xl gap-x-10 gap-y-3 px-5 py-6 text-xs leading-relaxed text-on-stage-muted ${GRID}`}>
          <p className="col-span-2 whitespace-nowrap md:col-span-1">© {new Date().getFullYear()} Aurora. Giữ toàn quyền.</p>
          <div className="col-span-2 md:col-span-3">
            <nav aria-label="Pháp lý">
              <ul className="flex flex-wrap gap-x-5 gap-y-1">
                {LEGAL.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className={`underline-offset-2 hover:underline ${LINK}`}>
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <p className="mt-2">
              Âm thanh piano: Salamander Grand Piano, Alexander Holm, giấy phép{" "}
              <a className="underline hover:text-white" href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">
                CC BY 3.0
              </a>
              . Đàn tranh: Versilian Community Sample Library,{" "}
              <a className="underline hover:text-white" href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noreferrer">
                CC0 1.0
              </a>
              . Nhận diện bàn tay: MediaPipe (Apache-2.0).
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

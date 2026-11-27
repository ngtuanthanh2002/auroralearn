"use client";

import { useReducedMotion } from "motion/react";
import { ArrowUp, ArrowUpRight, Clock, Mail, Phone } from "lucide-react";
import { useRef } from "react";
import { useOffscreenPause } from "@/components/ui/useOffscreenPause";
import { Cassette, Vinyl } from "@/components/instruments/Instruments";
import { Magnetic, Marquee, Reveal } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { CONTACT, FOOTER_ACCOUNT, FOOTER_PRACTICE, LEGAL, LIVE_ROUTE } from "@/lib/nav";
import { Logo } from "./Logo";
import { NavLink } from "./NavLink";

function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3Z" />
    </svg>
  );
}

function Column({ title, items }: { title: string; items: { href: string; label: string }[] }) {
  return (
    <nav aria-label={title}>
      <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-on-stage-muted">{title}</h2>
      <ul className="mt-7 flex flex-col gap-4 text-[15px]">
        {items.map((item) => {
          const active = item.href === LIVE_ROUTE;
          return (
            <li key={item.href}>
              <NavLink
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group inline-flex items-center gap-1.5 transition-colors",
                  active ? "font-bold text-mint" : "text-on-stage/80 hover:text-white",
                )}
              >
                <span className="relative">
                  {item.label}
                  <span className="absolute -bottom-0.5 left-0 h-px w-full origin-left scale-x-0 bg-current transition-transform duration-300 group-hover:scale-x-100" />
                </span>
                {active && <span className="size-1.5 rounded-full bg-mint shadow-[0_0_10px_rgba(23,224,188,0.9)]" />}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Footer() {
  const reduce = useReducedMotion();
  const word = useRef<HTMLParagraphElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  useOffscreenPause(footerRef);

  return (
    <footer ref={footerRef} className="relative isolate mt-32 overflow-hidden bg-stage text-on-stage md:mt-48">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="blob -left-72 -top-40 size-[56rem] animate-aurora-2 [--blob:rgba(47,75,216,0.32)]" />
        <div className="blob -bottom-64 -right-56 size-[48rem] animate-aurora-1 [--blob:rgba(23,224,188,0.16)]" />
      </div>

      {/* Dải chạy */}
      <div className="border-y border-white/10 bg-white/[0.03] py-5">
        <Marquee
          items={["Đàn thôi, ngại gì", "Mỗi ngày 15 phút", "Sai là chuyện nhỏ", "Bỏ cuộc mới là chuyện lớn", "Your song, your vibe"]}
          itemClassName="font-display text-2xl font-extrabold uppercase tracking-tight text-white/80 md:text-3xl"
          separator={<span className="text-mint">✦</span>}
        />
      </div>

      <div className="mx-auto max-w-7xl px-5">
        {/* CTA lớn */}
        <div className="relative flex flex-col gap-12 border-b border-white/10 py-20 md:flex-row md:items-end md:justify-between md:py-32">
          <Reveal>
            <h2 className="font-display max-w-3xl text-[clamp(2.4rem,6vw,4.8rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-white">
              Chạm phím đầu tiên,{" "}
              <span className="text-aurora font-serif font-semibold italic">phần còn lại</span> cứ để Aurora lo.
            </h2>
          </Reveal>
          <Reveal delay={0.15} className="flex items-center gap-6">
            <div className="relative hidden size-28 shrink-0 md:block">
              <Vinyl className="absolute inset-0 h-full w-full" />
            </div>
            <Magnetic>
              <a href="#bai-hoc" className="btn btn-mint group px-7 py-4 text-base">
                Học tiếp ngay
                <ArrowUpRight className="size-5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
              </a>
            </Magnetic>
          </Reveal>
          <div aria-hidden className="pointer-events-none absolute -top-8 right-[38%] hidden w-28 rotate-[10deg] lg:block">
            <div className={reduce ? undefined : "bob [--bob-dur:7s] [--bob-r:-6deg] [--bob-y:10px]"}>
              <Cassette className="h-auto w-full opacity-90" />
            </div>
          </div>
        </div>

        {/* Cột link */}
        <div className="grid grid-cols-2 gap-x-12 gap-y-14 py-20 md:grid-cols-[1.6fr_1fr_1fr_1.3fr] md:py-24">
          <Reveal className="col-span-2 md:col-span-1">
            <NavLink href={LIVE_ROUTE} aria-label="Aurora, về trang Học cơ bản" className="inline-flex">
              <Logo className="h-12 w-auto" />
            </NavLink>
            <p className="mt-7 max-w-sm text-sm leading-[1.9] text-on-stage-muted">
              AURORA là nền tảng web ứng dụng AI giúp bạn học và chơi piano từ chính những bài hát mình mê. Phân tích bài, tạo bài học,
              luyện trên piano ảo, chấm điểm và theo dõi tiến độ: tất cả trong một flow liền mạch.
            </p>
          </Reveal>
          <Reveal delay={0.08}>
            <Column title="Luyện tập" items={FOOTER_PRACTICE} />
          </Reveal>
          <Reveal delay={0.16}>
            <Column title="Tài khoản" items={FOOTER_ACCOUNT} />
          </Reveal>
          <Reveal delay={0.24} className="col-span-2 md:col-span-1">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-on-stage-muted">Liên hệ</h2>
            <ul className="mt-7 flex flex-col gap-4 text-[15px]">
              <li>
                <a href={`mailto:${CONTACT.email}`} className="inline-flex items-center gap-2.5 text-on-stage/80 transition-colors hover:text-white">
                  <span className="grid size-8 place-items-center rounded-full bg-white/5 ring-1 ring-white/10">
                    <Mail className="size-4 text-mint" aria-hidden />
                  </span>
                  {CONTACT.email}
                </a>
              </li>
              <li>
                <a href={CONTACT.phoneHref} className="inline-flex items-center gap-2.5 text-on-stage/80 transition-colors hover:text-white">
                  <span className="grid size-8 place-items-center rounded-full bg-white/5 ring-1 ring-white/10">
                    <Phone className="size-4 text-mint" aria-hidden />
                  </span>
                  {CONTACT.phone}
                </a>
              </li>
              <li className="inline-flex items-center gap-2.5 text-on-stage/80">
                <span className="grid size-8 place-items-center rounded-full bg-white/5 ring-1 ring-white/10">
                  <Clock className="size-4 text-mint" aria-hidden />
                </span>
                Hỗ trợ {CONTACT.hours}
              </li>
              <li>
                <a
                  href={CONTACT.facebook}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2.5 text-on-stage/80 transition-colors hover:text-white"
                >
                  <span className="grid size-8 place-items-center rounded-full bg-white/5 ring-1 ring-white/10">
                    <FacebookIcon className="size-4 text-mint" />
                  </span>
                  Facebook
                </a>
              </li>
            </ul>
          </Reveal>
        </div>
      </div>

      {/* Wordmark khổng lồ: spotlight theo con trỏ */}
      <div
        className="relative select-none overflow-hidden"
        onPointerMove={(e) => {
          const el = word.current;
          if (!el) return;
          const r = el.getBoundingClientRect();
          el.style.setProperty("--mx", `${e.clientX - r.left}px`);
          el.style.setProperty("--my", `${e.clientY - r.top}px`);
        }}
      >
        <p
          ref={word}
          aria-hidden
          className="font-display translate-y-[14%] text-center text-[23vw] font-extrabold leading-[0.82] tracking-[-0.07em] text-transparent"
          style={{
            backgroundImage:
              "radial-gradient(260px circle at var(--mx, 50%) var(--my, 40%), rgba(23,224,188,0.9), rgba(79,123,255,0.45) 40%, transparent 70%), linear-gradient(180deg, rgba(255,255,255,0.14), rgba(255,255,255,0.02))",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
          }}
        >
          AURORA
        </p>
      </div>

      {/* Thanh cuối */}
      <div className="relative border-t border-white/10 bg-stage/90">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-8 text-xs leading-relaxed text-on-stage-muted md:flex-row md:items-start md:justify-between">
          <div className="flex flex-col gap-2">
            <p>© 2026 Aurora. Giữ toàn quyền.</p>
            <ul className="flex flex-wrap gap-x-5 gap-y-1">
              {LEGAL.map((l) => (
                <li key={l.href}>
                  <NavLink href={l.href} className="underline-offset-2 transition-colors hover:text-white hover:underline">
                    {l.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <p>
              Âm thanh piano: Salamander Grand Piano, Alexander Holm, giấy phép{" "}
              <a className="underline hover:text-white" href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">
                CC BY 3.0
              </a>
              . Ký hiệu nhạc: Noto Music (SIL OFL).
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" })}
            className="group inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-white/20 px-4 py-2 font-semibold text-white transition hover:border-mint hover:text-mint"
          >
            Lên đầu trang
            <ArrowUp className="size-4 transition-transform group-hover:-translate-y-0.5" aria-hidden />
          </button>
        </div>
      </div>
    </footer>
  );
}

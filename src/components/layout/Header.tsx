"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { ArrowUpRight, Mail, Phone } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { CENTER_LINK, CONTACT, LIVE_ROUTE, LOGIN_LINK, MAIN_NAV } from "@/lib/nav";
import { Logo } from "./Logo";
import { NavLink } from "./NavLink";

export function Header() {
  const { scrollY, scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.3 });
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);

  useMotionValueEvent(scrollY, "change", (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    setScrolled(y > 24);
    // Cuộn xuống sâu thì ẩn header cho thoáng, cuộn lên là hiện lại
    setHidden(y > 640 && y > prev + 4 && !open);
    if (y < prev - 4) setHidden(false);
  });

  useEffect(() => {
    document.documentElement.style.overflow = open ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <motion.header
        className="fixed inset-x-0 top-0 z-50"
        animate={{ y: hidden ? "-110%" : "0%" }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      >
        <div
          className={cn(
            "transition-[background-color,box-shadow,border-color] duration-500",
            scrolled || open
              ? "border-b border-white/10 bg-stage/85 shadow-[0_12px_40px_-18px_rgba(5,10,36,0.8)] backdrop-blur-md"
              : "border-b border-transparent bg-transparent",
          )}
        >
          <div
            className={cn(
              "mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 transition-[height] duration-500",
              scrolled ? "h-16" : "h-20",
            )}
          >
            <NavLink href={LIVE_ROUTE} aria-label="Aurora, về trang Học cơ bản" className="flex shrink-0 items-center" onClick={() => setOpen(false)}>
              <Logo className={cn("w-auto transition-[height] duration-500", scrolled ? "h-9" : "h-10 sm:h-11")} />
            </NavLink>

            <nav className="hidden items-center xl:flex" aria-label="Menu chính" onPointerLeave={() => setHovered(null)}>
              {MAIN_NAV.map((item) => {
                const active = item.href === LIVE_ROUTE;
                return (
                  <NavLink
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onPointerEnter={() => setHovered(item.href)}
                    className={cn(
                      "relative isolate rounded-full px-3.5 py-2 text-[15px] font-semibold transition-colors",
                      active ? "text-mint" : "text-white/80 hover:text-white",
                    )}
                  >
                    {hovered === item.href && (
                      <motion.span
                        layoutId="nav-hover"
                        className="absolute inset-0 -z-10 rounded-full bg-white/10"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      />
                    )}
                    <span className="relative">
                      {item.label}
                      {active && (
                        <span className="absolute -bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-mint shadow-[0_0_10px_2px_rgba(23,224,188,0.8)]" />
                      )}
                    </span>
                  </NavLink>
                );
              })}
              <NavLink
                href={CENTER_LINK.href}
                className="ml-3 rounded-full border border-white/30 px-4 py-1.5 text-sm font-semibold text-white/90 transition-colors hover:border-white hover:bg-white/5 hover:text-white"
              >
                {CENTER_LINK.label}
              </NavLink>
            </nav>

            <div className="flex items-center gap-2">
              <NavLink href={LOGIN_LINK.href} className="btn btn-mint group px-4 py-2">
                {LOGIN_LINK.label}
                <ArrowUpRight className="size-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
              </NavLink>
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                aria-controls="mobile-menu"
                aria-label={open ? "Đóng menu" : "Mở menu"}
                className="relative grid size-10 place-items-center rounded-full border border-white/25 text-white transition-colors hover:bg-white/10 xl:hidden"
              >
                <span className="sr-only">Menu</span>
                <motion.span
                  className="absolute h-0.5 w-4.5 rounded bg-current"
                  animate={open ? { rotate: 45, y: 0 } : { rotate: 0, y: -4 }}
                />
                <motion.span
                  className="absolute h-0.5 w-4.5 rounded bg-current"
                  animate={open ? { rotate: -45, y: 0 } : { rotate: 0, y: 4 }}
                />
              </button>
            </div>
          </div>
          <motion.div
            aria-hidden
            className="h-[2px] origin-left bg-linear-to-r from-mint via-azure to-sky"
            style={{ scaleX: progress }}
          />
        </div>
      </motion.header>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            className="fixed inset-0 z-40 overflow-y-auto bg-stage pt-24 text-white xl:hidden"
            initial={{ clipPath: "circle(0% at calc(100% - 40px) 40px)" }}
            animate={{ clipPath: "circle(150% at calc(100% - 40px) 40px)" }}
            exit={{ clipPath: "circle(0% at calc(100% - 40px) 40px)" }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          >
            <div aria-hidden className="blob -right-48 -top-48 size-[36rem] [--blob:rgba(23,224,188,0.22)]" />
            <div aria-hidden className="blob -bottom-56 -left-48 size-[36rem] [--blob:rgba(47,75,216,0.35)]" />
            <nav className="relative mx-auto flex max-w-7xl flex-col px-5" aria-label="Menu di động">
              {[...MAIN_NAV, CENTER_LINK].map((item, i) => {
                const active = item.href === LIVE_ROUTE;
                return (
                  <motion.div
                    key={item.href}
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.12 + i * 0.05, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                    className="border-b border-white/10"
                  >
                    <NavLink
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => active && setOpen(false)}
                      className={cn(
                        "group flex items-center justify-between py-4 font-display text-3xl font-bold sm:text-4xl",
                        active ? "text-mint" : "text-white/90",
                      )}
                    >
                      <span className="flex items-baseline gap-3">
                        <span className="font-sans text-xs font-medium tracking-widest text-white/40">0{i + 1}</span>
                        {item.label}
                      </span>
                      <ArrowUpRight className="size-6 opacity-40 transition-all group-hover:translate-x-1 group-hover:opacity-100" aria-hidden />
                    </NavLink>
                  </motion.div>
                );
              })}
            </nav>
            <motion.div
              className="relative mx-auto mt-10 flex max-w-7xl flex-col gap-2 px-5 pb-12 text-sm text-on-stage-muted"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
            >
              <a href={`mailto:${CONTACT.email}`} className="inline-flex items-center gap-2 hover:text-white">
                <Mail className="size-4" aria-hidden /> {CONTACT.email}
              </a>
              <a href={CONTACT.phoneHref} className="inline-flex items-center gap-2 hover:text-white">
                <Phone className="size-4" aria-hidden /> {CONTACT.phone}
              </a>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

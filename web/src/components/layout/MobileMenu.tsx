"use client";

import { Menu, X } from "lucide-react";
import { useRef } from "react";
import { NavLinks } from "./NavLinks";

/** Menu gập cho màn hình hẹp hơn 1280 px: <details> không cần JavaScript để mở, chỉ cần JS để tự đóng sau khi bấm mục. */
export function MobileMenu() {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={ref} className="group relative xl:hidden">
      <summary
        className="flex size-10 cursor-pointer list-none items-center justify-center rounded-full border border-white/25 bg-white/5 text-white transition-colors hover:bg-white/10 group-open:border-mint group-open:bg-mint group-open:text-brand [&::-webkit-details-marker]:hidden"
        aria-label="Mở menu"
      >
        <Menu className="size-5 group-open:hidden" aria-hidden />
        <X className="hidden size-5 group-open:block" aria-hidden />
      </summary>
      <nav className="absolute right-0 top-13 flex max-h-[calc(100dvh-5rem)] w-[min(20rem,calc(100vw-2rem))] flex-col gap-1 overflow-y-auto rounded-3xl bg-surface p-3 text-ink shadow-[0_30px_70px_-20px_rgba(5,10,36,0.6)] ring-1 ring-line">
        <p className="px-4 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-muted">Đi đâu đây?</p>
        <NavLinks
          variant="menu"
          onNavigate={() => {
            if (ref.current) ref.current.open = false;
          }}
        />
      </nav>
    </details>
  );
}

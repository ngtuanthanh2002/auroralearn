"use client";

import { ArrowRight, Check } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useId, useState } from "react";

/**
 * Tab nhạc cụ ở trang chủ, theo khối "Piano / Guitar / Drum / Vocal Lessons" của mẫu MelodyMentor (tab đang chọn nền
 * xám nhạt chữ navy, tab khác nền mint). Nội dung là tính năng THẬT của Aurora, ảnh là ảnh chụp màn hình sản phẩm.
 */
export interface InstrumentTab {
  id: string;
  label: string;
  title: string;
  body: string;
  points: string[];
  image: string;
  alt: string;
  href: string;
  cta: string;
}

export function InstrumentTabs({ tabs }: { tabs: InstrumentTab[] }) {
  const [active, setActive] = useState(0);
  const baseId = useId();
  const tab = tabs[active];
  return (
    <div>
      {/* Thanh tab dạng pill; điện thoại vuốt ngang được, không xuống dòng lộn xộn */}
      <div className="scrollbar-none -mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
      <div role="tablist" aria-label="Nhạc cụ" className="mx-auto flex w-max gap-1.5 rounded-full border-2 border-brand bg-white p-1.5 shadow-[4px_4px_0_var(--brand)]">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            role="tab"
            id={`${baseId}-tab-${t.id}`}
            aria-selected={i === active}
            aria-controls={`${baseId}-panel-${t.id}`}
            onClick={() => setActive(i)}
            className={`whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-bold transition-colors ${
              i === active ? "rotate-[-2deg] bg-brand text-sun" : "text-ink-muted hover:bg-grape-soft hover:text-brand"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      </div>
      <div
        key={tab.id}
        role="tabpanel"
        id={`${baseId}-panel-${tab.id}`}
        aria-labelledby={`${baseId}-tab-${tab.id}`}
        className="tab-fade card mt-10 p-6 sm:p-8 md:p-12 lg:mt-6 lg:p-9"
      >
        {/* Tiêu đề trên cả thẻ thay vì trong cột chữ: cột chỉ rộng khoảng 555 px nên tiêu đề dài bị xuống dòng */}
        <h3 className="font-display text-2xl font-extrabold leading-snug tracking-[-0.02em] text-ink md:text-[2rem] lg:text-[1.75rem]">{tab.title}</h3>
        <div className="mt-8 grid items-center gap-10 lg:mt-5 lg:grid-cols-2 lg:gap-14">
        <div>
          <p className="leading-[1.8] text-ink-muted">{tab.body}</p>
          <ul className="mt-6 space-y-3 lg:mt-4 lg:space-y-2.5">
            {tab.points.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-sm text-ink">
                <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-lg border-2 border-brand bg-mint text-brand">
                  <Check className="size-3" aria-hidden strokeWidth={3} />
                </span>
                {p}
              </li>
            ))}
          </ul>
          <Link href={tab.href} className="btn-pill btn-mint mt-8 px-6 py-3 lg:mt-6">
            {tab.cta}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <Image
          key={tab.image}
          src={tab.image}
          alt={tab.alt}
          width={1600}
          height={1000}
          sizes="(min-width: 1024px) 40vw, 100vw"
          className="h-auto w-full rotate-[1.2deg] rounded-2xl border-2 border-brand shadow-[8px_8px_0_var(--brand)] transition-transform duration-500 hover:rotate-0"
        />
        </div>
      </div>
    </div>
  );
}

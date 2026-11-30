import type { ReactNode } from "react";
import { BeamedNotes, EighthNote, Headphones, Metronome, Sparkle, Vinyl } from "@/components/genz/Instruments";
import { HERO_ACCENT } from "@/lib/pageHeroes";

/**
 * Dải tiêu đề DÙNG CHUNG cho mọi trang công cụ (thư viện, chơi tự do, thêm bài, lớp học, tiến độ, bảng giá, quản
 * trị...). Một kiểu duy nhất (user 2026-10-25: các trang "chưa đồng bộ format, chiếm nhiều diện tích").
 *
 * Phong cách GenZ (2026-11-29, theo trang /co-ban mẫu):
 * - nền navy sâu, hai đốm sáng mint + cam (gradient tĩnh, không blur nên không tốn GPU), lưới mờ;
 * - tiêu đề chữ đậm lớn, phần cuối là TỪ NHẤN in nghiêng có chân chuyển sắc (bảng `HERO_ACCENT` trong
 *   lib/pageHeroes.ts, hoặc prop `accent`), kicker dạng chip;
 * - vài nhạc cụ nhỏ trôi nhẹ bên phải (chỉ màn rộng, CSS transform nên không giật).
 * - Chữ vẫn KHÔNG có hiệu ứng hiện dần: dải này lặp lại ở mỗi lần bấm menu (user 2026-10-25 thấy giật).
 * - chữ căn trái, thẳng mép trái với nội dung bên dưới (`width` phải trùng `max-w-*` của khối nội dung);
 * - nút hoặc trạng thái (`actions`) nằm bên phải tiêu đề trên máy tính, xuống dưới trên điện thoại.
 *
 * Không dùng cho /learn, /editor: sân khấu luyện tập cần chiều cao cho nốt rơi và bàn phím.
 */
export const PAGE_WIDTH = {
  "3xl": "max-w-3xl",
  "5xl": "max-w-5xl",
  "6xl": "max-w-6xl",
  "7xl": "max-w-7xl",
} as const;

const DECOS = [
  [Vinyl, BeamedNotes],
  [Headphones, EighthNote],
  [Metronome, BeamedNotes],
] as const;

/** Tách phần nhấn ở cuối tiêu đề (chỉ khi tiêu đề là chuỗi và kết thúc đúng bằng phần nhấn). */
function splitTitle(title: ReactNode, accent?: string): { head: ReactNode; tail: string | null } {
  if (typeof title !== "string") return { head: title, tail: null };
  const a = accent ?? HERO_ACCENT[title];
  if (!a || !title.endsWith(a) || a.length >= title.length) return { head: title, tail: null };
  return { head: title.slice(0, title.length - a.length), tail: a };
}

export function PageHero({
  kicker,
  title,
  accent,
  subtitle,
  actions,
  width = "7xl",
}: {
  kicker?: string;
  title: ReactNode;
  /** Phần cuối của tiêu đề được in nghiêng chuyển sắc; mặc định lấy theo bảng HERO_ACCENT. */
  accent?: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Bề ngang khối nội dung bên dưới, để chữ tiêu đề thẳng mép trái với nội dung. */
  width?: keyof typeof PAGE_WIDTH;
}) {
  const { head, tail } = splitTitle(title, accent);
  const [DecoA, DecoB] = DECOS[(typeof title === "string" ? title.length : 0) % DECOS.length];
  return (
    <section className="relative isolate overflow-hidden bg-stage text-white">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[linear-gradient(115deg,#0b1236_0%,#0e186f_45%,#3a1c8f_100%)]" />
        <div className="blob -right-24 -top-40 size-[34rem] [--blob:rgba(23,224,188,0.25)]" />
        <div className="blob -bottom-48 left-1/3 size-[30rem] [--blob:rgba(255,111,174,0.22)]" />
        {/* Hình khối màu nổi (GenZ v2) */}
        <div className="absolute -right-14 -top-20 size-28 rounded-full border-2 border-brand bg-sun opacity-95 md:-right-10 md:-top-14 md:size-56" />
        <div className="absolute -bottom-6 right-[30%] hidden h-14 w-40 rotate-[-14deg] rounded-full border-2 border-brand bg-pink md:block" />
        <div className="absolute left-[46%] top-6 hidden size-16 rounded-full border-[6px] border-mint/70 md:block" />
        <div className="bg-grid-dark absolute inset-0 [mask-image:radial-gradient(ellipse_70%_90%_at_30%_40%,black,transparent_80%)]" />
      </div>

      {/* Nhạc cụ nhỏ trôi nhẹ (trang trí): chỉ khi bên phải không có nút để khỏi đè lên nhau */}
      {!actions && (
      <div aria-hidden className="pointer-events-none absolute right-[6%] top-1/2 hidden -translate-y-1/2 lg:block">
        <div className="relative h-36 w-56">
          <div className="absolute right-0 top-0 w-28 rotate-6 opacity-90">
            <div className="bob [--bob-dur:7s] [--bob-y:10px]">
              <DecoA className="h-auto w-full" />
            </div>
          </div>
          <div className="absolute bottom-0 left-4 w-14 -rotate-12 opacity-90">
            <div className="bob [--bob-delay:1.2s] [--bob-dur:5.5s] [--bob-y:14px]">
              <DecoB className="h-auto w-full" />
            </div>
          </div>
          <Sparkle className="absolute left-0 top-2 size-4 text-flame" />
        </div>
      </div>
      )}

      <div
        className={`relative mx-auto flex w-full ${PAGE_WIDTH[width]} flex-col gap-6 px-5 pb-14 pt-10 md:flex-row md:items-end md:justify-between md:gap-10 md:pb-20 md:pt-14`}
      >
        <div className={`min-w-0 ${actions ? "" : "lg:pr-56"}`}>
          {kicker && <p className="kicker mb-5">{kicker}</p>}
          <h1 className="font-display text-[2rem] font-extrabold leading-[1.1] tracking-[-0.02em] sm:text-4xl md:text-5xl">
            {head}
            {tail && <span className="text-aurora pr-[0.08em] font-serif font-semibold italic">{tail}</span>}
          </h1>
          {subtitle && <p className="mt-5 max-w-2xl text-[15px] leading-[1.75] text-white/80 md:text-base">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
      </div>
      {/* Mép dưới gợn sóng nối vào nền giấy */}
      <svg aria-hidden viewBox="0 0 1440 40" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px h-5 w-full md:h-8">
        <path d="M0 40 L0 22 C 120 4, 240 4, 360 22 S 600 40, 720 22 S 960 4, 1080 22 S 1320 40, 1440 22 L1440 40 Z" fill="var(--paper)" />
      </svg>
    </section>
  );
}

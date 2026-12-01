"use client";

import { ArrowRight, Camera, Keyboard, Mic, MousePointerClick, Piano } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { FloatingInstruments } from "@/components/genz/FloatingInstruments";
import { Magnetic, Marquee } from "@/components/genz/motion";
import { useOffscreenPause } from "@/components/genz/useOffscreenPause";
import { roundFont } from "./heroFont";

/**
 * Hero trang chủ theo phong cách GenZ (2026-11-29, giống trang /co-ban mẫu): nền aurora navy, nhạc cụ bay lơ lửng KÉO
 * THẢ được (user rất thích), tiêu đề trộn chữ đậm + chữ nghiêng có chân, hai dải băng chữ chạy (mint + cam).
 * Nội dung giữ đúng dữ kiện của bản cũ: Aurora nghe micro, nhận MIDI, nhìn tay qua camera rồi chấm theo bản nhạc.
 *
 * Hiệu năng: đốm sáng là gradient tĩnh (không blur), nhạc cụ nhấp nhô bằng CSS, mọi animation lặp tạm dừng khi hero
 * ra khỏi màn hình (useOffscreenPause).
 */
const INPUTS = [
  { icon: MousePointerClick, label: "Chuột & cảm ứng" },
  { icon: Keyboard, label: "Bàn phím máy tính" },
  { icon: Piano, label: "Đàn MIDI" },
  { icon: Mic, label: "Micro" },
  { icon: Camera, label: "Camera" },
];

const TAPE_A = ["Không cần năng khiếu", "Chấm từng nốt", "Piano · Đàn tranh · Đàn nguyệt", "Học bài bạn mê", "0 áp lực"];
const TAPE_B = ["Nốt rơi theo phách", "Camera soi ngón", "3 bản phối dễ · vừa · khó", "Đàn MIDI cắm là chạy", "Chạy ngay trên trình duyệt"];

const STATS: Array<[string, string, string]> = [
  ["5", "cách nhập nốt", "Chuột, bàn phím, MIDI, micro, camera"],
  ["4", "mức chấm", "Đúng, sai cao độ, bỏ lỡ, thừa"],
  ["3", "bản phối", "Dễ, vừa, khó cho mỗi bài"],
];

export function HomeHero() {
  const ref = useRef<HTMLElement>(null);
  useOffscreenPause(ref);

  return (
    <section ref={ref} className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-stage text-white">
      {/* Nền aurora: gradient tĩnh + 2 đốm trôi chậm bằng transform */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(120%_85%_at_50%_0%,#1b2a95_0%,#0e186f_38%,#0b1236_78%)]" />
        <div className="blob -left-[18%] -top-[34%] h-full w-[80%] animate-aurora-1 [--blob:rgba(23,224,188,0.28)]" />
        <div className="blob -right-[18%] -top-[6%] h-[90%] w-[74%] animate-aurora-2 [--blob:rgba(79,123,255,0.42)]" />
        <div className="blob -bottom-[40%] left-[20%] h-[80%] w-[70%] [--blob:rgba(255,122,26,0.18)]" />
        <div className="bg-grid-dark absolute inset-0 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_45%,black_20%,transparent_80%)]" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-linear-to-t from-stage to-transparent" />
      </div>

      <FloatingInstruments containerRef={ref} />

      {/* Khối chữ đứng yên khi cuộn; pointer-events-none để ngón tay/chuột chạm xuyên tới đồ chơi, phần bấm được bật lại */}
      <div className="pointer-events-none relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-6 pb-56 pt-24 text-center sm:pb-40 lg:pb-36 lg:pt-20 [&_a]:pointer-events-auto">
        <p className="hero-in chip-dark" style={{ animationDelay: "0s" }}>
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping-soft rounded-full bg-mint" />
            <span className="relative inline-flex size-2 rounded-full bg-mint" />
          </span>
          Học nhạc cụ bằng camera &amp; AI
        </p>

        <h1 className="mt-8 select-none font-display lg:mt-5">
          <span className="block text-[clamp(1.15rem,2.3vw,1.75rem)] font-semibold tracking-[0.01em] text-white/85">
            <span className="hero-mask"><span className="hero-word" style={{ animationDelay: "0.10s" }}>Học</span></span>{" "}<span className="hero-mask"><span className="hero-word" style={{ animationDelay: "0.16s" }}>piano</span></span>{" "}<span className="hero-mask"><span className="hero-word" style={{ animationDelay: "0.22s" }}>theo</span></span>
          </span>
          <span className="relative z-10 mb-4 mt-1 block sm:mb-5">
            <span
              className="hero-pop text-aurora inline-block px-[0.12em] font-serif text-[clamp(4.2rem,11vw,8.75rem)] font-semibold hero-fit-vibe italic leading-[1.02]"
              style={{ animationDelay: "0.3s" }}
            >
              vibe
            </span>
          </span>
          <span className={`${roundFont.className} block text-[clamp(3.3rem,10.5vw,8.6rem)] font-extrabold uppercase hero-fit-big leading-[1.05] tracking-[-0.01em]`}>
            <span className="hero-mask"><span className="hero-word" style={{ animationDelay: "0.45s" }}>của</span></span>{" "}<span className="hero-mask"><span className="hero-word" style={{ animationDelay: "0.54s" }}>bạn</span></span>
          </span>
        </h1>

        {/* Slogan thương hiệu (user 2026-11-30). Nửa sau màu cam cho chữ "Heat". */}
        <p
          className="hero-in mt-6 font-display text-sm lg:mt-4 font-extrabold uppercase tracking-[0.22em] text-white/90 sm:text-base"
          style={{ animationDelay: "0.6s" }}
        >
          Learn the Beat, <span className="text-flame">Feel the Heat</span>
        </p>

        <p className="hero-in mt-5 max-w-2xl text-base lg:mt-3 lg:max-w-3xl leading-[1.8] text-white/75 md:text-lg" style={{ animationDelay: "0.65s" }}>
          Aurora lắng nghe từng nốt, soi từng ngón tay và chỉ ra chỗ sai ngay lúc bạn đang tập. Cùng Aurora khám phá giai
          điệu, học nhạc thật chill!
        </p>

        <ul aria-label="Cách nhập nốt" className="mt-7 flex flex-wrap items-center justify-center gap-2 lg:mt-5 hero-hide-short">
          {INPUTS.map(({ icon: Icon, label }, i) => (
            <li key={label} className="hero-in chip-dark px-3 py-1.5 text-xs font-medium" style={{ animationDelay: `${0.8 + i * 0.06}s` }}>
              <Icon className="size-3.5 text-mint" aria-hidden />
              {label}
            </li>
          ))}
        </ul>

        <div className="hero-in mt-10 flex flex-wrap items-center justify-center gap-4 lg:mt-7" style={{ animationDelay: "0.95s" }}>
          <Magnetic>
            <Link href="/library" className="btn-pill btn-mint group px-7 py-3.5 text-base">
              Bắt đầu luyện tập
              <span className="grid size-6 place-items-center rounded-full bg-brand text-mint transition-transform duration-300 group-hover:translate-x-0.5">
                <ArrowRight className="size-3.5" aria-hidden />
              </span>
            </Link>
          </Magnetic>
          <Link href="/co-ban" className="btn-pill btn-outline-light px-7 py-3.5 text-base">
            Mới tập? Học cơ bản
          </Link>
        </div>

        <dl
          className="hero-in mt-14 grid w-full max-w-2xl grid-cols-3 gap-3 border-t border-white/12 pt-7 text-left sm:gap-6 lg:mt-6 lg:pt-5 hero-hide-shorter"
          style={{ animationDelay: "1.1s" }}
        >
          {STATS.map(([n, k, v]) => (
            <div key={k}>
              <dt className="font-display text-sm font-bold text-white sm:text-base">
                {/* Số chạy từ 0 lên (RevealObserver); máy chủ vẫn vẽ sẵn số cuối */}
                <span className="text-flame mr-1 text-3xl font-extrabold sm:text-4xl" data-count-to={n}>
                  {n}
                </span>
                {k}
              </dt>
              <dd className="mt-1.5 text-xs leading-snug text-white/60">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-[7.5rem] z-10 mx-auto hidden max-w-7xl justify-end px-6 sm:flex">
        <p className="font-serif text-base italic text-white/60">psst… kéo thử mấy món đồ chơi này đi ↗</p>
      </div>

      {/* Hai dải băng chéo: mint + cam */}
      <div className="absolute inset-x-0 bottom-0 z-30 h-28 sm:h-32">
        <div className="absolute -left-[5%] -right-[5%] bottom-9 rotate-[2deg] bg-flame py-2.5 text-brand shadow-[0_10px_30px_-10px_rgba(0,0,0,0.6)] sm:bottom-11">
          <Marquee items={TAPE_B} reverse itemClassName="font-display text-sm font-extrabold uppercase tracking-wider sm:text-base" />
        </div>
        <div className="absolute -left-[5%] -right-[5%] bottom-6 -rotate-[2.5deg] bg-mint py-3 text-brand shadow-[0_14px_40px_-12px_rgba(23,224,188,0.7)] sm:bottom-8">
          <Marquee items={TAPE_A} itemClassName="font-display text-base font-extrabold uppercase tracking-wide sm:text-lg" separator="✺" />
        </div>
      </div>
    </section>
  );
}

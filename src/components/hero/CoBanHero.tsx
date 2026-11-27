"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ArrowDown, Keyboard, MousePointerClick, Piano, Smartphone } from "lucide-react";
import { useRef } from "react";
import { Magnetic, Marquee, SplitWords, EASE_OUT_EXPO } from "@/components/ui/motion";
import { useOffscreenPause } from "@/components/ui/useOffscreenPause";
import { FloatingInstruments } from "./FloatingInstruments";

const INPUTS = [
  { icon: MousePointerClick, label: "Chuột" },
  { icon: Smartphone, label: "Cảm ứng" },
  { icon: Keyboard, label: "Bàn phím máy tính" },
  { icon: Piano, label: "Đàn MIDI" },
];

const TAPE_A = ["Không cần năng khiếu", "Chỉ cần bắt đầu", "Đô Rê Mi Fa Sol La Si", "7 level · 0 áp lực", "Chấm điểm tức thì", "Học xong là flex được"];
const TAPE_B = ["Chuột", "Cảm ứng", "Bàn phím", "Đàn MIDI", "Piano ảo xịn xò", "Tiếng grand piano thật", "Câu đố luyện tai"];

export function CoBanHero({ nextLevel, doneCount }: { nextLevel: number; doneCount: number }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const contentY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 140]);
  const contentOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  useOffscreenPause(ref);

  const ctaLabel = doneCount === 0 ? "Vào học Level 1" : doneCount >= 7 ? "Ôn lại các bài" : `Học tiếp Level ${nextLevel + 1}`;

  return (
    <section
      ref={ref}
      id="top"
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-stage text-white"
    >
      {/* Nền aurora */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(120%_85%_at_50%_0%,#1b2a95_0%,#0e186f_38%,#0b1236_78%)]" />
        <div className="blob -left-[18%] -top-[34%] h-[100%] w-[80%] animate-aurora-1 [--blob:rgba(23,224,188,0.3)]" />
        <div className="blob -right-[18%] -top-[6%] h-[90%] w-[74%] animate-aurora-2 [--blob:rgba(79,123,255,0.45)]" />
        <div className="blob -bottom-[38%] left-[10%] h-[80%] w-[80%] animate-aurora-3 [--blob:rgba(143,176,255,0.28)]" />
        <div className="bg-grid-dark absolute inset-0 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_45%,black_20%,transparent_80%)]" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-linear-to-t from-stage to-transparent" />
      </div>

      <FloatingInstruments containerRef={ref} />

      <motion.div
        style={{ y: contentY, opacity: contentOpacity }}
        className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-6 pb-40 pt-28 text-center will-change-transform sm:pb-36"
      >
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 16, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, ease: EASE_OUT_EXPO }}
          className="glass-dark inline-flex items-center gap-2.5 rounded-full px-4 py-1.5 text-[13px] font-semibold text-white/90"
        >
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping-soft rounded-full bg-mint" />
            <span className="relative inline-flex size-2 rounded-full bg-mint" />
          </span>
          Học cơ bản
          <span className="h-3.5 w-px bg-white/25" />
          <span className="text-white/70">Lộ trình 7 level · Free</span>
        </motion.div>

        <h1 id="hero-title" className="font-display mt-8 select-none">
          <span className="sr-only">Học cơ bản: </span>
          <span className="block text-[clamp(1.15rem,2.3vw,1.75rem)] font-semibold tracking-[0.01em] text-white/85">
            <SplitWords text="Học piano theo" delay={0.15} />
          </span>
          <span className="relative z-10 -mt-[0.06em] mb-[0.02em] block sm:-mb-[0.16em]">
            <motion.span
              className="text-aurora inline-block -rotate-3 px-[0.12em] font-serif text-[clamp(4.2rem,11vw,8.75rem)] font-semibold italic leading-[1.02]"
              initial={reduce ? false : { opacity: 0, scale: 0.6, rotate: -14 }}
              animate={{ opacity: 1, scale: 1, rotate: -3 }}
              transition={{ type: "spring", stiffness: 120, damping: 12, delay: 0.35 }}
            >
              vibe
            </motion.span>
            <svg
              aria-hidden
              viewBox="0 0 300 30"
              className="absolute -bottom-[0.02em] left-1/2 w-[clamp(9rem,24vw,19rem)] -translate-x-[42%] text-mint"
            >
              <motion.path
                d="M4 20 C 40 6, 70 6, 100 16 S 160 28, 196 14 S 262 2, 296 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="5"
                strokeLinecap="round"
                initial={reduce ? false : { pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 1.1, delay: 0.9, ease: "easeInOut" }}
              />
            </svg>
          </span>
          <span className="block text-[clamp(3.3rem,10.5vw,8.6rem)] font-extrabold uppercase leading-[1.04] tracking-[-0.045em]">
            <SplitWords text="của bạn" delay={0.5} stagger={0.09} />
          </span>
        </h1>

        <motion.p
          initial={reduce ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.75, ease: EASE_OUT_EXPO }}
          className="mt-9 max-w-xl text-base leading-[1.8] text-white/70 md:text-lg"
        >
          Từ con số 0 đến bản nhạc đầu tay chỉ sau 7 level. Học bằng hình, chấm điểm tức thì, mở khóa từng bài như chơi game.
        </motion.p>

        <motion.ul
          aria-label="Cách chơi"
          className="mt-7 flex flex-wrap items-center justify-center gap-2.5"
          initial="hidden"
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.9 } } }}
        >
          {INPUTS.map(({ icon: Icon, label }) => (
            <motion.li
              key={label}
              variants={{ hidden: reduce ? {} : { opacity: 0, y: 10, scale: 0.9 }, show: { opacity: 1, y: 0, scale: 1 } }}
              className="glass-dark inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white/85"
            >
              <Icon className="size-3.5 text-mint" aria-hidden />
              {label}
            </motion.li>
          ))}
        </motion.ul>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 1.05, ease: EASE_OUT_EXPO }}
          className="mt-10 flex flex-wrap items-center justify-center gap-4"
        >
          <Magnetic>
            <a href="#bai-hoc" className="btn btn-mint group px-7 py-3.5 text-[15px]">
              {ctaLabel}
              <span className="grid size-6 place-items-center rounded-full bg-brand text-mint transition-transform duration-300 group-hover:translate-y-0.5">
                <ArrowDown className="size-3.5" aria-hidden />
              </span>
            </a>
          </Magnetic>
          <a href="#lo-trinh" className="btn btn-ghost-light px-6 py-3.5 text-[15px]">
            Xem lộ trình 7 level
          </a>
        </motion.div>
      </motion.div>

      {/* Gợi ý kéo đồ chơi */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[7.5rem] z-10 mx-auto hidden max-w-7xl justify-end px-6 sm:flex">
        <p className="font-serif text-base italic text-white/60">psst… kéo thử mấy món đồ chơi này đi ↗</p>
      </div>

      {/* Hai dải băng chéo */}
      <div aria-hidden={false} className="absolute inset-x-0 bottom-0 z-30 h-28 sm:h-32">
        <div className="absolute -left-[5%] -right-[5%] bottom-9 rotate-[2deg] bg-electric py-2.5 text-white shadow-[0_10px_30px_-10px_rgba(0,0,0,0.6)] sm:bottom-11">
          <Marquee items={TAPE_B} reverse itemClassName="font-display text-sm font-bold uppercase tracking-wider sm:text-base" />
        </div>
        <div className="absolute -left-[5%] -right-[5%] bottom-6 -rotate-[2.5deg] bg-mint py-3 text-brand shadow-[0_14px_40px_-12px_rgba(23,224,188,0.7)] sm:bottom-8">
          <Marquee items={TAPE_A} itemClassName="font-display text-base font-extrabold uppercase tracking-wide sm:text-lg" separator="✺" />
        </div>
      </div>
    </section>
  );
}

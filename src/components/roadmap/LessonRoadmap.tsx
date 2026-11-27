"use client";

import { motion, useReducedMotion } from "motion/react";
import { Check, Lock, RotateCcw } from "lucide-react";
import { useEffect, useRef } from "react";
import { LessonIcon } from "@/components/lesson/LessonIcon";
import { Reveal, SplitWords, EASE_OUT_EXPO } from "@/components/ui/motion";
import { Headphones, Sparkle } from "@/components/instruments/Instruments";
import { cn } from "@/lib/cn";
import { LESSONS, isUnlocked } from "@/lib/lessons";

function ProgressRing({ value, total }: { value: number; total: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const pct = total ? value / total : 0;
  return (
    <div className="relative grid size-16 place-items-center">
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--color-surface-2)" strokeWidth="6" />
        <motion.circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke="url(#ring-grad)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ duration: 1, ease: EASE_OUT_EXPO }}
        />
        <defs>
          <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#17e0bc" />
            <stop offset="1" stopColor="#2f4bd8" />
          </linearGradient>
        </defs>
      </svg>
      <span className="font-display text-sm font-bold text-ink">{Math.round(pct * 100)}%</span>
    </div>
  );
}

export function LessonRoadmap({
  completed,
  current,
  onSelect,
  onReset,
}: {
  completed: Set<string>;
  current: number;
  onSelect: (index: number) => void;
  onReset: () => void;
}) {
  const reduce = useReducedMotion();
  const scroller = useRef<HTMLOListElement>(null);
  const doneCount = LESSONS.filter((l) => completed.has(l.id)).length;
  // vạch tiến độ: tới node của bài đang mở
  const trackPct = (Math.max(current, 0) / (LESSONS.length - 1)) * 100;

  // Mobile: tự cuộn tới thẻ đang học
  useEffect(() => {
    const el = scroller.current?.children[current] as HTMLElement | undefined;
    const box = scroller.current;
    if (!el || !box || box.scrollWidth <= box.clientWidth) return;
    box.scrollTo({ left: el.offsetLeft - 20, behavior: "smooth" });
  }, [current]);

  return (
    <section id="lo-trinh" aria-labelledby="lo-trinh-title" className="relative scroll-mt-20">
      <div className="mx-auto max-w-7xl px-5">
        <div className="flex flex-col gap-10 md:flex-row md:items-end md:justify-between">
          <Reveal className="max-w-2xl">
            <p className="kicker">
              <Sparkle className="size-3.5 text-mint" /> Lộ trình
            </p>
            <h2 id="lo-trinh-title" className="font-display mt-5 text-4xl font-extrabold leading-[1.08] text-ink md:text-[3.4rem]">
              <SplitWords text="7 level, mở khóa" inView /> <br className="hidden md:block" />
              <span className="text-aurora-ink font-serif font-semibold italic">từng bước một.</span>
            </h2>
            <p className="mt-6 max-w-lg text-base leading-[1.8] text-ink-muted">
              Xong bài trước mới mở bài sau. Không vội, không áp lực, mỗi ngày một level là bạn đã hơn hôm qua rồi.
            </p>
          </Reveal>

          <Reveal delay={0.1} className="flex items-center gap-5 self-start rounded-2xl border border-line bg-white p-4 pr-7 shadow-[0_10px_30px_-18px_rgba(17,22,52,0.4)] md:self-auto">
            <ProgressRing value={doneCount} total={LESSONS.length} />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Tiến độ</p>
              <p className="font-display text-lg font-bold text-ink" data-testid="lesson-progress-count">
                Đã xong {doneCount}/{LESSONS.length} bài
              </p>
              {doneCount > 0 && (
                <button
                  type="button"
                  onClick={onReset}
                  className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-ink-muted transition-colors hover:text-electric"
                >
                  <RotateCcw className="size-3" aria-hidden /> Học lại từ đầu
                </button>
              )}
            </div>
          </Reveal>
        </div>

        <nav aria-label="Bản đồ bài học" className="relative mt-16 md:mt-20">
          {/* Stepper trang trí (desktop): đường ray + node */}
          <div aria-hidden className="relative mb-8 hidden grid-cols-7 gap-5 xl:grid">
            <div className="absolute left-[calc((100%-120px)/14)] right-[calc((100%-120px)/14)] top-1/2 h-1 -translate-y-1/2 rounded-full bg-line">
              <motion.div
                className="h-full rounded-full bg-linear-to-r from-mint via-mint to-electric shadow-[0_0_16px_rgba(23,224,188,0.6)]"
                initial={false}
                animate={{ width: `${trackPct}%` }}
                transition={{ duration: 0.9, ease: EASE_OUT_EXPO }}
              />
            </div>
            {LESSONS.map((lesson, i) => {
              const done = completed.has(lesson.id);
              const open = isUnlocked(i, completed);
              const active = i === current;
              return (
                <div key={lesson.id} className="relative flex justify-center">
                  <span
                    className={cn(
                      "relative grid size-11 place-items-center rounded-full text-sm font-bold transition-colors duration-500",
                      active
                        ? "bg-brand text-mint shadow-[0_0_0_6px_rgba(23,224,188,0.25)]"
                        : done
                          ? "bg-mint text-brand"
                          : open
                            ? "bg-white text-ink ring-2 ring-line-strong"
                            : "bg-surface-2 text-ink-muted ring-1 ring-line",
                    )}
                  >
                    {active && !reduce && <span className="absolute inset-0 animate-ping-soft rounded-full bg-mint/40" />}
                    {done && !active ? <Check className="size-5" strokeWidth={3} /> : !open ? <Lock className="size-4" /> : <span className="relative">{i + 1}</span>}
                  </span>
                </div>
              );
            })}
          </div>

          <ol
            ref={scroller}
            className="scrollbar-none -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-6 pt-1 xl:mx-0 xl:grid xl:grid-cols-7 xl:gap-5 xl:overflow-visible xl:px-0"
          >
            {LESSONS.map((lesson, i) => {
              const done = completed.has(lesson.id);
              const open = isUnlocked(i, completed);
              const active = i === current;
              const state = active ? "current" : done ? "done" : open ? "open" : "locked";
              return (
                <motion.li
                  key={lesson.id}
                  className="w-[78%] shrink-0 snap-start sm:w-[46%] md:w-[31%] lg:w-[23%] xl:w-auto"
                  initial={reduce ? false : { opacity: 0, y: 30 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.7, delay: i * 0.06, ease: EASE_OUT_EXPO }}
                >
                  <button
                    type="button"
                    disabled={!open}
                    onClick={() => onSelect(i)}
                    aria-current={active ? "step" : undefined}
                    aria-label={
                      open
                        ? `Bài ${i + 1}: ${lesson.title}${done ? ", đã xong" : ""}`
                        : `Bài ${i + 1}: ${lesson.title}, đang khóa. Hoàn thành bài ${i} để mở`
                    }
                    title={open ? lesson.title : `Hoàn thành bài ${i}: ${LESSONS[i - 1]?.title} để mở`}
                    data-state={state}
                    className={cn(
                      "group relative flex h-full min-h-48 w-full flex-col items-start rounded-2xl p-5 text-left transition-all duration-500 xl:min-h-44",
                      active
                        ? "ring-spin bg-white shadow-[0_20px_50px_-20px_rgba(47,75,216,0.55)] xl:-translate-y-1"
                        : done
                          ? "border border-mint/40 bg-mint-soft/60 hover:-translate-y-1 hover:shadow-[0_16px_40px_-20px_rgba(13,148,136,0.6)]"
                          : open
                            ? "border border-line bg-white hover:-translate-y-1 hover:border-line-strong"
                            : "cursor-not-allowed border border-dashed border-line-strong/80 bg-surface-2/50",
                    )}
                  >
                    {/* Node */}
                    <span className="flex w-full items-center justify-between xl:hidden">
                      <span
                        className={cn(
                          "relative z-10 grid size-12 place-items-center rounded-full text-base font-bold transition-all duration-500 xl:size-11",
                          active
                            ? "bg-brand text-mint shadow-[0_0_0_6px_rgba(23,224,188,0.25)]"
                            : done
                              ? "bg-mint text-brand"
                              : open
                                ? "bg-white text-ink ring-2 ring-line-strong"
                                : "bg-surface-2 text-ink-muted ring-1 ring-line",
                        )}
                      >
                        {active && !reduce && <span className="absolute inset-0 animate-ping-soft rounded-full bg-mint/40" />}
                        {done && !active ? (
                          <Check className="size-5" strokeWidth={3} aria-hidden />
                        ) : !open ? (
                          <Lock className="size-4" aria-hidden />
                        ) : (
                          <span className="relative">{i + 1}</span>
                        )}
                      </span>
                      <span className="font-mono text-[11px] font-semibold tracking-widest text-ink-muted xl:hidden">LV.0{i + 1}</span>
                    </span>

                    <span className="hidden font-mono text-[11px] font-semibold tracking-widest text-ink-muted xl:block">LV.0{i + 1}</span>
                    <span className="mt-5 flex items-start gap-2 xl:mt-3">
                      <LessonIcon
                        kind={lesson.icon}
                        className={cn("mt-1 size-4 shrink-0", active ? "text-electric" : done ? "text-mint-ink" : "text-ink-muted")}
                        aria-hidden
                      />
                      <span className={cn("font-display text-[15px] font-bold leading-snug", open ? "text-ink" : "text-ink-muted")}>
                        {lesson.short}
                      </span>
                    </span>
                    {/* tagline: ẩn ở desktop 7 cột cho thẻ thoáng (đã có ở phần bài học) */}
                    <span className="mt-2 text-[13px] leading-relaxed text-ink-muted xl:hidden">{lesson.tagline}</span>

                    <span className="mt-auto pt-6">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider",
                          active
                            ? "bg-brand text-mint"
                            : done
                              ? "bg-mint/25 text-mint-ink"
                              : open
                                ? "bg-surface-2 text-ink"
                                : "bg-transparent text-ink-muted",
                        )}
                      >
                        {active ? (
                          <>
                            <span className="size-1.5 rounded-full bg-mint" /> Đang học
                          </>
                        ) : done ? (
                          "Đã xong ✓"
                        ) : open ? (
                          "Sẵn sàng"
                        ) : (
                          "Đang khóa"
                        )}
                      </span>
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </ol>
        </nav>
      </div>

      {/* Nhạc cụ trang trí trôi nhẹ */}
      <div aria-hidden className="pointer-events-none absolute -top-16 right-[4%] hidden w-24 -rotate-12 opacity-90 lg:block">
        <div className="bob [--bob-dur:6s] [--bob-y:12px] [--bob-r:6deg]">
          <Headphones className="h-auto w-full" />
        </div>
      </div>
    </section>
  );
}

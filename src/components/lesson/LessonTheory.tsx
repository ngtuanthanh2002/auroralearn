"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Pause, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getPianoEngine } from "@/lib/audio";
import { cn } from "@/lib/cn";
import { LESSONS, type Figure, type Lesson, type NoteType } from "@/lib/lessons";
import { Metronome, Sparkle } from "@/components/instruments/Instruments";
import { EASE_OUT_EXPO } from "@/components/ui/motion";
import { HandFigure } from "./figures/HandFigure";
import { KeyboardFigure } from "./figures/KeyboardFigure";
import { StaffFigure } from "./figures/StaffFigure";
import { LessonIcon } from "./LessonIcon";

const BEAT = 0.42; // giây / phách khi "Nghe thử"
const DUR: Record<NoteType, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5 };

/** Chuỗi nốt để "Nghe thử" một hình minh họa. */
function figureNotes(fig: Figure): Array<{ midi: number; beats: number; finger?: number }> {
  if (fig.kind === "keyboard") return fig.keys.map((k) => ({ midi: k.midi, beats: 1, finger: k.finger }));
  if (fig.kind === "staff") return fig.notes.map((n) => ({ midi: n.midi, beats: DUR[n.type ?? "quarter"] }));
  return fig.hand === "right"
    ? [60, 62, 64, 65, 67].map((m, i) => ({ midi: m, beats: 1, finger: i + 1 }))
    : [48, 50, 52, 53, 55].map((m, i) => ({ midi: m, beats: 1, finger: 5 - i }));
}

function FigureView({ figure, playing }: { figure: Figure; playing: number }) {
  if (figure.kind === "keyboard") return <KeyboardFigure keys={figure.keys} low={figure.low} high={figure.high} playing={playing} />;
  if (figure.kind === "staff") return <StaffFigure clef={figure.clef} notes={figure.notes} playing={playing} />;
  const fingers = figureNotes(figure);
  return <HandFigure hand={figure.hand} highlight={figure.highlight} playingFinger={playing >= 0 ? fingers[playing]?.finger : null} />;
}

export function LessonTheory({
  lesson,
  index,
  step,
  onStep,
  onGoPractice,
  canPrev,
  canNext,
  onPrevLesson,
  onNextLesson,
  done,
}: {
  lesson: Lesson;
  index: number;
  step: number;
  onStep: (s: number) => void;
  onGoPractice: () => void;
  canPrev: boolean;
  canNext: boolean;
  onPrevLesson: () => void;
  onNextLesson: () => void;
  done: boolean;
}) {
  const reduce = useReducedMotion();
  const [playing, setPlaying] = useState(-1);
  const timers = useRef<number[]>([]);
  const current = lesson.steps[Math.min(step, lesson.steps.length - 1)];
  const isLast = step >= lesson.steps.length - 1;

  const stop = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setPlaying(-1);
  };

  // đổi bước/bài thì dừng phát
  useEffect(() => stop, [lesson.id, step]);

  const listen = () => {
    if (playing >= 0) return stop();
    const engine = getPianoEngine();
    engine.unlock();
    const seq = figureNotes(current.figure);
    let t = 0.08;
    seq.forEach((n, i) => {
      const d = n.beats * BEAT;
      engine.play(n.midi, Math.max(0.35, d * 0.95), 0.7, t);
      timers.current.push(window.setTimeout(() => setPlaying(i), t * 1000));
      t += d;
    });
    timers.current.push(window.setTimeout(() => setPlaying(-1), t * 1000 + 250));
  };

  const stepRefs = useRef<Array<HTMLLIElement | null>>([]);

  /** Đổi bước; trên mobile cuộn bước vừa mở vào tầm mắt sau khi accordion co giãn xong. */
  const goStep = (next: number) => {
    onStep(next);
    if (typeof window === "undefined" || window.innerWidth >= 768) return;
    window.setTimeout(() => {
      const el = stepRefs.current[next];
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      if (top < 80 || top > window.innerHeight * 0.55) {
        el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      }
    }, 480);
  };

  const renderFigure = (main: boolean) => (
    <figure
      className="rounded-[22px] border border-line bg-paper p-2.5"
      data-testid={main ? "lesson-figure" : "lesson-figure-mobile"}
      data-kind={current.figure.kind}
    >
      <div className="flex items-center justify-between gap-2 px-2 pb-2.5 pt-1">
        <span className="hidden items-center gap-1.5 sm:flex" aria-hidden>
          <span className="size-2.5 rounded-full bg-[#ff8a80]" />
          <span className="size-2.5 rounded-full bg-[#ffd166]" />
          <span className="size-2.5 rounded-full bg-mint" />
        </span>
        <span className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
          Minh họa · {step + 1}/{lesson.steps.length}
        </span>
        <button
          type="button"
          onClick={listen}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition",
            playing >= 0 ? "bg-mint text-brand" : "bg-brand text-white hover:bg-brand-hover",
          )}
        >
          {playing >= 0 ? <Pause className="size-3.5" aria-hidden /> : <Volume2 className="size-3.5" aria-hidden />}
          {playing >= 0 ? "Dừng" : "Nghe thử"}
        </button>
      </div>
      <div className="relative grid min-h-52 place-items-center overflow-hidden rounded-2xl border border-line/70 bg-white px-3 py-6 md:min-h-64 md:px-4 md:py-7">
        <div aria-hidden className="bg-grid-light pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${lesson.id}-${step}`}
            className="relative w-full"
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.97 }}
            transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
          >
            <FigureView figure={current.figure} playing={playing} />
          </motion.div>
        </AnimatePresence>
      </div>
      <figcaption className="px-2 pb-2 pt-4 text-center text-[13px] font-semibold text-ink-muted">{current.figure.caption}</figcaption>
    </figure>
  );

  return (
    <section id="bai-hoc" aria-labelledby="ly-thuyet" className="relative mx-auto w-full max-w-7xl scroll-mt-24 px-5">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.9, ease: EASE_OUT_EXPO }}
        className="relative overflow-hidden rounded-[28px] border border-line bg-white shadow-[0_40px_90px_-50px_rgba(14,24,111,0.45)]"
      >
        {/* Header bài */}
        <div className="bg-grid-light relative overflow-hidden border-b border-line px-6 py-8 md:px-14 md:py-12">
          <div aria-hidden className="blob -right-32 -top-48 size-[32rem] [--blob:rgba(23,224,188,0.22)]" />
          <div aria-hidden className="blob -bottom-56 left-1/4 size-[32rem] [--blob:rgba(79,123,255,0.14)]" />
          <div className="relative flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <p className="kicker">
                Bài {index + 1}/{LESSONS.length} · Lý thuyết
                {done && (
                  <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-mint/20 px-2 py-0.5 text-[10px] tracking-wider text-mint-ink">
                    <Check className="size-3" strokeWidth={3} aria-hidden /> Đã xong
                  </span>
                )}
              </p>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={lesson.id}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                >
                  <h2 id="ly-thuyet" className="font-display mt-4 flex items-center gap-4 text-3xl font-extrabold leading-tight text-ink md:text-[2.6rem]">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand text-mint shadow-[0_10px_24px_-10px_rgba(14,24,111,0.8)] md:size-12">
                      <LessonIcon kind={lesson.icon} className="size-5 md:size-6" aria-hidden />
                    </span>
                    {lesson.title}
                  </h2>
                  <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-muted">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-xs font-bold text-white">
                      <Sparkle className="size-3 text-mint" /> {lesson.tagline}
                    </span>
                    <span>{lesson.summary}</span>
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="flex items-center gap-2 self-start md:self-auto">
              <button
                type="button"
                onClick={onPrevLesson}
                disabled={!canPrev}
                aria-label="Bài trước"
                className="grid size-10 place-items-center rounded-full border border-line bg-white text-ink transition hover:border-ink hover:bg-ink hover:text-white disabled:pointer-events-none disabled:opacity-35"
              >
                <ChevronLeft className="size-5" aria-hidden />
              </button>
              <span className="min-w-16 text-center font-display text-sm font-bold text-ink">
                {String(index + 1).padStart(2, "0")} <span className="text-ink-muted">/ 0{LESSONS.length}</span>
              </span>
              <button
                type="button"
                onClick={onNextLesson}
                disabled={!canNext}
                aria-label={canNext ? "Bài tiếp theo" : "Bài tiếp theo (hoàn thành bài này để mở)"}
                title={canNext ? "Bài tiếp theo" : "Hoàn thành phần thực hành để mở bài tiếp theo"}
                className="grid size-10 place-items-center rounded-full border border-line bg-white text-ink transition hover:border-ink hover:bg-ink hover:text-white disabled:pointer-events-none disabled:opacity-35"
              >
                <ChevronRight className="size-5" aria-hidden />
              </button>
            </div>
          </div>
        </div>

        {/* Nội dung */}
        <div className="grid gap-10 px-5 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:gap-14 md:px-14 md:py-14">
          <ol className="flex flex-col gap-3 md:gap-4" aria-label="Các bước">
            {lesson.steps.map((s, i) => {
              const active = i === step;
              const passed = i < step;
              return (
                <li
                  key={`${lesson.id}-${i}`}
                  ref={(el) => {
                    stepRefs.current[i] = el;
                  }}
                  className="scroll-mt-24"
                >
                  <div
                    className={cn(
                      "group relative overflow-hidden rounded-2xl border transition-all duration-500",
                      active
                        ? "border-mint bg-linear-to-br from-mint-soft via-white to-brand-soft/40 shadow-[0_18px_40px_-24px_rgba(13,148,136,0.7)]"
                        : "border-line bg-white hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_12px_30px_-22px_rgba(17,22,52,0.5)]",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="step-bar"
                        className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-mint"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onStep(i)}
                      aria-current={active ? "step" : undefined}
                      aria-expanded={active}
                      className="flex w-full items-center gap-4 px-4 py-4 text-left md:gap-5 md:px-6 md:py-5"
                    >
                      <span
                        className={cn(
                          "font-display grid size-9 shrink-0 place-items-center rounded-xl text-sm font-extrabold transition-colors duration-500",
                          active ? "bg-mint text-brand" : passed ? "bg-brand text-white" : "bg-surface-2 text-ink",
                        )}
                      >
                        {passed ? <Check className="size-4" strokeWidth={3} aria-hidden /> : String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="min-w-0 flex-1 text-[15px] font-bold leading-snug text-ink md:text-base">
                        <span className="text-ink-muted">Bước {i + 1}:</span> {s.title}
                      </span>
                      {!active && (
                        <ArrowRight
                          className="size-4 shrink-0 text-ink-muted transition-all md:opacity-0 md:group-hover:translate-x-0.5 md:group-hover:opacity-100"
                          aria-hidden
                        />
                      )}
                    </button>
                    <AnimatePresence initial={false}>
                      {active && (
                        <motion.div
                          className="overflow-hidden"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                        >
                          <p className="px-4 pb-5 text-[15px] leading-[1.8] text-ink/80 md:pb-6 md:pl-[5.25rem] md:pr-6">{s.body}</p>
                          {/* Mobile: hình minh họa nằm ngay trong bước đang mở, khỏi phải cuộn tìm */}
                          <div className="px-3 pb-3 md:hidden">{renderFigure(false)}</div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </li>
              );
            })}

            {/* Điều hướng bước */}
            <li className="mt-4 flex flex-wrap items-center gap-3 md:mt-6">
              <button
                type="button"
                onClick={() => goStep(Math.max(0, step - 1))}
                disabled={step === 0}
                aria-label="Bước trước"
                className="btn btn-ghost px-4"
              >
                <ArrowLeft className="size-4" aria-hidden /> <span className="max-sm:hidden">Bước trước</span>
              </button>
              {isLast ? (
                <button type="button" onClick={onGoPractice} className="btn btn-mint group flex-1 px-5 sm:flex-none">
                  Sang phần thực hành
                  <ArrowDown className="size-4 transition-transform group-hover:translate-y-0.5" aria-hidden />
                </button>
              ) : (
                <button type="button" onClick={() => goStep(step + 1)} className="btn btn-navy group flex-1 px-5 sm:flex-none">
                  Bước tiếp theo
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </button>
              )}
              <span className="ml-auto hidden items-center gap-1.5 sm:flex" aria-hidden>
                {lesson.steps.map((_, i) => (
                  <motion.span
                    key={i}
                    className={cn("h-1.5 rounded-full", i <= step ? "bg-mint" : "bg-line")}
                    animate={{ width: i === step ? 28 : 8 }}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  />
                ))}
              </span>
            </li>
          </ol>

          {/* Khung minh họa (tablet/desktop) */}
          <div className="hidden md:sticky md:top-24 md:block md:self-start">
            {renderFigure(true)}
            {lesson.icon === "beat" && (
              <div aria-hidden className="pointer-events-none mx-auto -mt-2 w-16">
                <Metronome className="h-auto w-full" />
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </section>
  );
}

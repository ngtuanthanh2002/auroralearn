"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  Camera,
  Check,
  CircleCheck,
  CircleX,
  Headphones,
  Info,
  Keyboard,
  LogOut,
  Piano,
  Play,
  RotateCcw,
  Trophy,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { getPianoEngine } from "@/lib/audio";
import { cn } from "@/lib/cn";
import { chordKeys, LESSONS, type Hand, type KeyNote, type Lesson } from "@/lib/lessons";
import { noteLabel } from "@/lib/notes";
import { BeamedNotes, EighthNote, Sparkle } from "@/components/instruments/Instruments";
import { EASE_OUT_EXPO } from "@/components/ui/motion";
import { useOffscreenPause } from "@/components/ui/useOffscreenPause";
import { CameraPanel } from "./CameraPanel";
import { Confetti } from "./Confetti";
import { PianoKeyboard, type ActiveInfo, type GuideInfo } from "./PianoKeyboard";
import { usePianoInput, type NoteSource } from "./usePianoInput";

const HAND_COLOR: Record<Hand, string> = { right: "#4f7bff", left: "#f59e0b" };
const NEUTRAL = "#17e0bc";
const MISS = "#ff8a9a";
const PRAISE = ["Chuẩn luôn!", "Mượt!", "Đỉnh!", "Ngon lành!", "Quá đã!", "Xịn sò!", "Bén!", "Đúng vibe!"];

type Feedback = { ok: boolean | null; text: string } | null;
interface QuizState {
  round: number;
  target: number;
  correct: number;
  answered: "right" | "wrong" | null;
  finished: boolean;
}
interface RhythmState {
  phase: "countin" | "tapping" | "done";
  beat: number;
  targets: number[];
  results: Array<number | null> | null;
}

const fmt = (k: KeyNote) => `${noteLabel(k.midi, "both")} (ngón ${k.finger}, tay ${k.hand === "left" ? "trái" : "phải"})`;

function pick(pool: number[], avoid: number | null) {
  const list = pool.length > 1 && avoid !== null ? pool.filter((m) => m !== avoid) : pool;
  return list[Math.floor(Math.random() * list.length)];
}

const engineSubscribe = (fn: () => void) => getPianoEngine().subscribe(fn);
const engineReady = () => getPianoEngine().ready;
const serverReady = () => false;

export function PracticeStage({
  lesson,
  index,
  done,
  showHints,
  onToggleHints,
  onComplete,
  onNextLesson,
}: {
  lesson: Lesson;
  index: number;
  done: boolean;
  showHints: boolean;
  onToggleHints: () => void;
  onComplete: (lessonId: string, score?: number) => void;
  onNextLesson: () => void;
}) {
  const reduce = useReducedMotion();
  const engine = getPianoEngine();
  const audioReady = useSyncExternalStore(engineSubscribe, engineReady, serverReady);

  // ── trạng thái bài tập ──
  const [seqIdx, setSeqIdx] = useState(0);
  const [finished, setFinished] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [chordId, setChordId] = useState(lesson.chords?.[0]?.id ?? "C");
  const [hand, setHand] = useState<Hand>("right");
  const [chordsDone, setChordsDone] = useState<Set<string>>(() => new Set());
  const [quiz, setQuiz] = useState<QuizState | null>(null);
  const [rhythm, setRhythm] = useState<RhythmState | null>(null);
  const [camera, setCamera] = useState(false);
  const [burst, setBurst] = useState(0);
  const [active, setActive] = useState<Record<number, ActiveInfo>>({});

  const recent = useRef<Array<{ midi: number; t: number }>>([]);
  const taps = useRef<number[]>([]);
  const timers = useRef<number[]>([]);
  const pressId = useRef(0);
  const sectionRef = useRef<HTMLElement>(null);
  useOffscreenPause(sectionRef);

  const chord = lesson.chords?.find((c) => c.id === chordId) ?? lesson.chords?.[0];
  const chordNotes = useMemo(() => (chord ? chordKeys(chord, hand) : null), [chord, hand]);
  const seq = lesson.exercise?.kind === "sequence" ? lesson.exercise.steps : null;
  const rhythmDef = lesson.exercise?.kind === "rhythm" ? lesson.exercise.def : null;
  const need = lesson.chordsToComplete ?? 1;
  const showActions = finished || done || !!quiz?.finished;

  const later = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  useEffect(() => () => clearTimers(), []);

  const reset = useCallback(() => {
    clearTimers();
    setSeqIdx(0);
    setFinished(false);
    setFeedback(null);
    setRhythm(null);
    setQuiz(null);
    recent.current = [];
    taps.current = [];
  }, []);

  const celebrate = useCallback(() => {
    setBurst((b) => b + 1);
    window.setTimeout(() => getPianoEngine().celebrate(), 160);
  }, []);

  const complete = useCallback(
    (score?: number) => {
      if (done && score === undefined) return;
      onComplete(lesson.id, score);
    },
    [done, lesson.id, onComplete],
  );

  // ── phím gợi ý ──
  const guide = useMemo(() => {
    const g: Record<number, GuideInfo> = {};
    if (quiz) {
      if (quiz.answered) g[quiz.target] = { color: NEUTRAL };
    } else if (!finished) {
      if (chordNotes) chordNotes.forEach((k) => (g[k.midi] = { color: HAND_COLOR[k.hand], finger: k.finger }));
      else if (seq?.[seqIdx]) g[seq[seqIdx].midi] = { color: HAND_COLOR[seq[seqIdx].hand], finger: seq[seqIdx].finger };
    }
    return g;
  }, [quiz, finished, chordNotes, seq, seqIdx]);
  const guideRef = useRef(guide);
  const pianoScroller = useRef<HTMLDivElement>(null);

  // Màn hình hẹp: tự cuộn bàn phím để phím cần bấm nằm giữa
  const guideKey = Object.keys(guide)
    .map(Number)
    .sort((a, b) => a - b)[0];
  const scrollPianoTo = useCallback((midi: number, align: "center" | "start") => {
    const box = pianoScroller.current;
    if (!box || box.scrollWidth <= box.clientWidth + 4) return;
    const key = box.querySelector<HTMLElement>(`[data-midi="${midi}"]`);
    if (!key) return;
    const boxRect = box.getBoundingClientRect();
    const keyRect = key.getBoundingClientRect();
    const offset = align === "center" ? box.clientWidth / 2 - keyRect.width / 2 : 28;
    box.scrollTo({ left: Math.max(0, box.scrollLeft + (keyRect.left - boxRect.left) - offset), behavior: "smooth" });
  }, []);
  useEffect(() => {
    scrollPianoTo(guideKey ?? 60, "center");
  }, [guideKey, scrollPianoTo]);
  useEffect(() => {
    guideRef.current = guide;
  }, [guide]);

  // ── xử lý một nốt ──
  const handleNote = (midi: number, time: number) => {
    // Câu đố nghe nốt
    if (quiz && lesson.quiz) {
      if (quiz.answered || quiz.finished) return;
      const ok = midi === quiz.target;
      const correct = quiz.correct + (ok ? 1 : 0);
      const rounds = lesson.quiz.rounds;
      const last = quiz.round >= rounds;
      setQuiz({ ...quiz, correct, answered: ok ? "right" : "wrong" });
      setFeedback(
        ok
          ? { ok: true, text: `Chuẩn! Đó là ${noteLabel(quiz.target, "both")}. Tai thính ghê.` }
          : { ok: false, text: `Bạn bấm ${noteLabel(midi, "both")}, còn nốt vừa phát là ${noteLabel(quiz.target, "both")}.` },
      );
      const pool = lesson.quiz.pool;
      const prevTarget = quiz.target;
      later(1000, () => {
        if (last) {
          const pass = correct >= Math.ceil(rounds / 2);
          setQuiz((q) => (q ? { ...q, finished: true } : q));
          setFeedback({ ok: pass, text: `Câu đố xong: đúng ${correct}/${rounds} nốt. ${pass ? "Đôi tai này xịn đó!" : "Nghe thêm vài lượt là quen thôi."}` });
          if (pass) celebrate();
          complete(Math.round((correct / rounds) * 100));
        } else {
          const next = pick(pool, prevTarget);
          setQuiz({ round: quiz.round + 1, target: next, correct, answered: null, finished: false });
          setFeedback(null);
          engine.play(next, 1.2, 0.8);
        }
      });
      return;
    }

    // Gõ nhịp: ghi lại thời điểm bấm
    if (rhythmDef) {
      if (rhythm && rhythm.phase !== "done") taps.current.push(time);
      return;
    }

    if (finished) return;

    // Hợp âm
    if (chordNotes && chord) {
      recent.current = [...recent.current.filter((r) => time - r.t <= 2.5), { midi, t: time }];
      const pressed = new Set(recent.current.map((r) => r.midi));
      const missing = chordNotes.filter((k) => !pressed.has(k.midi));
      if (chordNotes.some((k) => k.midi === midi)) {
        if (missing.length === 0) {
          setFinished(true);
          const nd = new Set(chordsDone).add(chord.id);
          setChordsDone(nd);
          const all = nd.size >= need;
          setFeedback({
            ok: true,
            text: `Chuẩn hợp âm ${chord.name} (${chord.symbol})!${all ? " Đủ combo, qua màn rồi!" : ` Đã đúng ${nd.size}/${need} hợp âm, chọn hợp âm khác để tiếp.`}`,
          });
          celebrate();
          if (all) complete();
        } else {
          setFeedback({ ok: null, text: `Ngon, còn thiếu: ${missing.map(fmt).join(", ")}.` });
        }
      } else {
        setFeedback({ ok: false, text: `Bạn bấm ${noteLabel(midi, "both")}, nốt này không thuộc hợp âm ${chord.symbol}.` });
      }
      return;
    }

    // Chuỗi nốt
    if (!seq) return;
    const target = seq[seqIdx];
    if (midi === target.midi) {
      if (seqIdx + 1 >= seq.length) {
        setSeqIdx(seq.length);
        setFinished(true);
        setFeedback({ ok: true, text: "Hoàn thành bài tập! Slay quá 🎉" });
        celebrate();
        complete();
      } else {
        setSeqIdx(seqIdx + 1);
        setFeedback({ ok: true, text: `${PRAISE[seqIdx % PRAISE.length]} Tiếp theo: ${fmt(seq[seqIdx + 1])}.` });
      }
    } else {
      setFeedback({ ok: false, text: `Lệch xíu rồi: bạn bấm ${noteLabel(midi, "both")}, cần bấm ${fmt(target)}.` });
    }
  };
  const handleRef = useRef(handleNote);
  useEffect(() => {
    handleRef.current = handleNote;
  });

  // ── noteOn / noteOff dùng chung cho chuột, cảm ứng, bàn phím, MIDI ──
  const noteOn = useCallback(
    (midi: number, source: NoteSource, time: number, velocity = 0.8) => {
      const eng = getPianoEngine();
      if (source !== "midi") void eng.unlock();
      eng.noteOn(midi, velocity);
      const g = guideRef.current[midi];
      const hasGuide = Object.keys(guideRef.current).length > 0;
      const color = g ? g.color : hasGuide ? MISS : NEUTRAL;
      const id = ++pressId.current;
      setActive((a) => ({ ...a, [midi]: { id, color, finger: g?.finger } }));
      handleRef.current(midi, time);
    },
    [],
  );
  const noteOff = useCallback((midi: number) => {
    getPianoEngine().noteOff(midi);
    setActive((a) => {
      if (!(midi in a)) return a;
      const n = { ...a };
      delete n[midi];
      return n;
    });
  }, []);
  const { midi, connectMidi } = usePianoInput(noteOn, noteOff);

  // Tải sample khi trình duyệt rảnh
  useEffect(() => {
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (idle) idle(() => void getPianoEngine().load());
    else window.setTimeout(() => void getPianoEngine().load(), 1500);
  }, []);

  // ── gõ nhịp ──
  const startRhythm = async () => {
    if (!rhythmDef) return;
    clearTimers();
    await engine.unlock();
    const spb = 60 / rhythmDef.bpm;
    const now = performance.now() / 1000;
    const start = now + 0.5;
    const countIn = Array.from({ length: rhythmDef.countIn }, (_, i) => start + i * spb);
    const targets = Array.from({ length: rhythmDef.beats }, (_, i) => start + (rhythmDef.countIn + i) * spb);
    countIn.forEach((t, i) => engine.click(i === 0, t - now));
    targets.forEach((t, i) => engine.click(i % 4 === 0, t - now));
    taps.current = [];
    setFeedback(null);
    setRhythm({ phase: "countin", beat: 0, targets, results: null });
    countIn.forEach((t, i) => later((t - now) * 1000, () => setRhythm((r) => (r ? { ...r, phase: "countin", beat: i } : r))));
    targets.forEach((t, i) => later((t - now) * 1000, () => setRhythm((r) => (r ? { ...r, phase: "tapping", beat: i } : r))));
    const endAt = targets[targets.length - 1] + rhythmDef.toleranceSec + 0.3;
    later((endAt - now) * 1000, () => {
      // bù độ trễ loa: người dùng nghe tiếng tick muộn hơn lịch một chút
      const lat = Math.min(0.12, engine.latency);
      const used = new Set<number>();
      const results = targets.map((target) => {
        const t = target + lat;
        let best = -1;
        let bestD = Infinity;
        taps.current.forEach((tap, j) => {
          if (used.has(j)) return;
          const d = Math.abs(tap - t);
          if (d <= rhythmDef.toleranceSec && d < bestD) {
            best = j;
            bestD = d;
          }
        });
        if (best < 0) return null;
        used.add(best);
        return taps.current[best] - t;
      });
      const hits = results.filter((r) => r !== null).length;
      const needHits = Math.ceil(0.75 * results.length);
      const pass = hits >= needHits;
      setRhythm((r) => (r ? { ...r, phase: "done", results } : r));
      setFeedback(
        pass
          ? { ok: true, text: `Qua màn: trúng ${hits}/${results.length} phách. Cảm nhịp ổn áp ghê!` }
          : { ok: false, text: `Trúng ${hits}/${results.length} phách, cần ít nhất ${needHits}. Bấm “Gõ lại” để thử lần nữa nha.` },
      );
      if (pass) {
        setFinished(true);
        celebrate();
        complete();
      }
    });
  };

  // ── câu đố ──
  const startQuiz = () => {
    if (!lesson.quiz) return;
    void engine.unlock();
    const t = pick(lesson.quiz.pool, null);
    clearTimers();
    setQuiz({ round: 1, target: t, correct: 0, answered: null, finished: false });
    setFeedback(null);
    later(250, () => engine.play(t, 1.2, 0.8));
  };

  // ── tiêu đề / tiến độ ──
  const title = quiz ? "Câu đố nghe nốt" : chordNotes && chord ? `Bấm hợp âm ${chord.name} (${chord.symbol})` : rhythmDef ? "Gõ theo nhịp" : "Bài tập";
  const prompt = quiz
    ? lesson.quiz?.prompt
    : chordNotes && chord
      ? `Bấm ${chordNotes.map(fmt).join(", ")}. Bấm cùng lúc, hoặc lần lượt trong 2.5 giây.`
      : lesson.exercise?.prompt;

  let progress = 0;
  if (quiz && lesson.quiz) progress = (quiz.round - (quiz.answered || quiz.finished ? 0 : 1)) / lesson.quiz.rounds;
  else if (chordNotes) progress = Math.min(1, chordsDone.size / need);
  else if (rhythm && rhythmDef) progress = rhythm.phase === "done" ? 1 : rhythm.phase === "tapping" ? (rhythm.beat + 1) / rhythmDef.beats : 0;
  else if (seq) progress = finished ? 1 : seqIdx / seq.length;
  if (done && !quiz && !rhythm && seqIdx === 0 && !finished) progress = 1;

  const defaultHint = rhythmDef
    ? "Bấm “Bắt đầu gõ nhịp” rồi gõ phím bất kỳ theo tiếng tick."
    : audioReady
      ? "Bấm phím để bắt đầu nào."
      : "Bấm một phím bất kỳ để bật âm thanh rồi bắt đầu.";

  const FeedbackIcon = feedback?.ok === true ? CircleCheck : feedback?.ok === false ? CircleX : Info;

  return (
    <section
      ref={sectionRef}
      id="thuc-hanh"
      aria-labelledby="thuc-hanh-title"
      className="relative mx-auto w-full max-w-7xl scroll-mt-20 px-5"
    >
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.9, ease: EASE_OUT_EXPO }}
        className="relative isolate overflow-hidden rounded-[28px] bg-stage px-5 py-8 text-on-stage shadow-[0_40px_100px_-40px_rgba(11,18,54,0.9)] md:px-14 md:py-14"
      >
        {/* Nền */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="blob -left-56 -top-64 size-[44rem] animate-aurora-1 [--blob:rgba(23,224,188,0.16)]" />
          <div className="blob -right-64 -top-20 size-[50rem] animate-aurora-2 [--blob:rgba(47,75,216,0.38)]" />
          <div className="bg-grid-dark absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_70%)]" />
          {!reduce &&
            [8, 22, 41, 63, 78, 91].map((left, i) => (
              <span
                key={left}
                className="absolute bottom-0 animate-float-up"
                style={{ left: `${left}%`, animationDelay: `${i * 2.3}s`, animationDuration: `${12 + (i % 3) * 3}s` }}
              >
                {/* keyframe float-up tự animate opacity, nên độ mờ đặt ở lớp trong */}
                <span className="block opacity-20">{i % 2 ? <EighthNote className="w-6" /> : <BeamedNotes className="w-8" />}</span>
              </span>
            ))}
        </div>

        <Confetti seed={burst} />

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="kicker kicker-on-dark">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping-soft rounded-full bg-mint" />
                <span className="relative inline-flex size-2 rounded-full bg-mint" />
              </span>
              Thực hành · Level {index + 1}
            </p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.h2
                key={title}
                id="thuc-hanh-title"
                className="font-display mt-2 text-2xl font-extrabold text-white md:text-4xl"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
              >
                {title}
              </motion.h2>
            </AnimatePresence>
          </div>
          <div className="flex items-center gap-3">
            {done && (
              <motion.span
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="inline-flex items-center gap-1.5 rounded-full bg-mint/15 px-3 py-1.5 text-xs font-bold text-mint ring-1 ring-mint/30"
                data-testid="lesson-done-badge"
              >
                <Trophy className="size-4" aria-hidden /> Đã hoàn thành bài này
              </motion.span>
            )}
          </div>
        </div>

        {/* Thanh tiến độ */}
        <div className="mt-8 flex items-center gap-4">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
            <motion.div
              className="relative h-full rounded-full bg-linear-to-r from-mint to-azure"
              initial={false}
              animate={{ width: `${Math.round(progress * 100)}%` }}
              transition={{ type: "spring", stiffness: 120, damping: 20 }}
            >
              <span className="absolute inset-y-0 right-0 w-8 bg-white/40 blur-sm" />
            </motion.div>
          </div>
          <span className="w-10 text-right font-display text-sm font-bold text-white/80">{Math.round(progress * 100)}%</span>
        </div>

        {/* Chọn hợp âm */}
        {lesson.chords && !quiz && (
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn hợp âm">
              {lesson.chords.map((c) => {
                const on = c.id === chord?.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setChordId(c.id);
                      reset();
                    }}
                    aria-pressed={on}
                    className={cn(
                      "inline-flex min-w-12 items-center justify-center gap-1 rounded-full px-3.5 py-1.5 font-display text-sm font-bold transition-all duration-300",
                      on ? "scale-105 bg-mint text-brand shadow-[0_8px_24px_-8px_rgba(23,224,188,0.8)]" : "border border-white/25 text-white hover:border-white/60 hover:bg-white/10",
                    )}
                  >
                    {chordsDone.has(c.id) && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
                    {c.symbol}
                  </button>
                );
              })}
            </div>
            <div className="relative flex rounded-full border border-white/20 bg-white/5 p-0.5" role="group" aria-label="Chọn tay">
              {(["right", "left"] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => {
                    setHand(h);
                    reset();
                  }}
                  aria-pressed={hand === h}
                  className={cn("relative rounded-full px-3.5 py-1 text-xs font-bold transition-colors", hand === h ? "text-brand" : "text-white/80 hover:text-white")}
                >
                  {hand === h && (
                    <motion.span layoutId="hand-pill" className="absolute inset-0 rounded-full bg-mint" transition={{ type: "spring", stiffness: 420, damping: 32 }} />
                  )}
                  <span className="relative">Tay {h === "right" ? "phải" : "trái"}</span>
                </button>
              ))}
            </div>
            <span className="text-xs font-semibold text-white/70">
              Đúng {chordsDone.size}/{need} hợp âm để qua màn
            </span>
          </div>
        )}

        <p className="mt-7 max-w-2xl text-base leading-[1.75] text-white/85">{prompt}</p>

        {/* Chip chuỗi nốt */}
        {seq && !quiz && (
          <ol className="mt-6 flex flex-wrap gap-2" aria-label="Tiến độ bài tập">
            {seq.map((k, i) => {
              const passed = i < seqIdx || finished;
              const now = i === seqIdx && !finished;
              return (
                <li
                  key={i}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors duration-300",
                    now && !reduce && "bob [--bob-dur:1.2s] [--bob-r:0deg] [--bob-y:3px]",
                    passed
                      ? "bg-hit text-white"
                      : now
                        ? "bg-mint text-brand shadow-[0_0_0_3px_rgba(23,224,188,0.25),0_8px_20px_-6px_rgba(23,224,188,0.8)]"
                        : "bg-white/10 text-white/70",
                  )}
                >
                  {passed && <Check className="size-3" strokeWidth={3.5} aria-hidden />}
                  {noteLabel(k.midi, "vi")}
                  <span className={cn("grid size-4 place-items-center rounded-full text-[10px]", now ? "bg-brand text-mint" : "bg-black/20")}>{k.finger}</span>
                </li>
              );
            })}
          </ol>
        )}

        {/* Gõ nhịp */}
        {rhythmDef && !quiz && (
          <div className="mt-6 flex flex-col gap-5" data-testid="rhythm-exercise">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-widest text-white/60">Đếm vào</span>
                <ol className="flex gap-1.5" aria-label="Phách đếm vào">
                  {Array.from({ length: rhythmDef.countIn }, (_, i) => {
                    const on = rhythm?.phase === "countin" && rhythm.beat === i;
                    const past = rhythm && (rhythm.phase !== "countin" || rhythm.beat > i);
                    return (
                      <motion.li
                        key={i}
                        animate={{ scale: on ? 1.35 : 1 }}
                        className={cn("grid size-6 place-items-center rounded-full text-[10px] font-bold", on ? "bg-mint text-brand" : past ? "bg-white/40 text-stage" : "bg-white/10 text-white/60")}
                      >
                        {4 - i}
                      </motion.li>
                    );
                  })}
                </ol>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-widest text-white/60">Gõ</span>
                <ol className="flex gap-1.5" aria-label="Phách phải gõ">
                  {Array.from({ length: rhythmDef.beats }, (_, i) => {
                    const res = rhythm?.results?.[i];
                    const on = rhythm?.phase === "tapping" && rhythm.beat === i;
                    const past = rhythm?.phase === "tapping" && rhythm.beat > i;
                    const cls =
                      rhythm?.phase === "done"
                        ? res == null
                          ? "bg-missed/40 text-white/70"
                          : "bg-hit text-white"
                        : on
                          ? "bg-mint text-brand shadow-[0_0_24px_rgba(23,224,188,0.9)]"
                          : past
                            ? "bg-white/40 text-stage"
                            : "bg-white/10 text-white/60";
                    return (
                      <motion.li
                        key={i}
                        animate={{ scale: on ? 1.3 : 1 }}
                        transition={{ type: "spring", stiffness: 600, damping: 18 }}
                        className={cn("grid size-8 place-items-center rounded-full text-xs font-bold", cls)}
                      >
                        {rhythm?.phase === "done" ? (res == null ? "×" : <Check className="size-3.5" strokeWidth={3} />) : i + 1}
                      </motion.li>
                    );
                  })}
                </ol>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={startRhythm}
                disabled={!!rhythm && rhythm.phase !== "done"}
                className="btn btn-mint px-5"
                data-testid="rhythm-start"
              >
                <Play className="size-4" aria-hidden />
                {rhythm && rhythm.phase !== "done" ? "Đang gõ nhịp…" : rhythm ? "Gõ lại" : "Bắt đầu gõ nhịp"}
              </button>
              <span className="text-xs text-white/60">
                {rhythmDef.bpm} BPM · lệch tối đa {Math.round(rhythmDef.toleranceSec * 1000)}ms vẫn tính
              </span>
            </div>
          </div>
        )}

        {/* Câu đố */}
        {quiz && lesson.quiz && (
          <div className="mt-6 flex flex-wrap items-center gap-3" data-testid="quiz-panel">
            <span className="flex items-center gap-1.5">
              {Array.from({ length: lesson.quiz.rounds }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    "size-2.5 rounded-full",
                    i < quiz.round - 1 || (i === quiz.round - 1 && (quiz.answered || quiz.finished)) ? "bg-mint" : i === quiz.round - 1 ? "bg-white" : "bg-white/20",
                  )}
                />
              ))}
            </span>
            <span className="text-sm font-bold text-white">
              Nốt {Math.min(quiz.round, lesson.quiz.rounds)}/{lesson.quiz.rounds} · đúng {quiz.correct}
            </span>
            {!quiz.finished && (
              <button type="button" onClick={() => engine.play(quiz.target, 1.2, 0.8)} className="btn btn-ghost-light px-3.5 py-1.5" data-testid="quiz-replay">
                <Headphones className="size-4" aria-hidden /> Nghe lại
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                clearTimers();
                setQuiz(null);
                setFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-white/80 hover:bg-white/10"
            >
              <LogOut className="size-3.5" aria-hidden /> Thoát câu đố
            </button>
          </div>
        )}

        {/* Phản hồi */}
        <div className="mt-6 min-h-7" aria-live="polite" data-testid="lesson-feedback">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={feedback?.text ?? defaultHint}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className={cn(
                "inline-flex items-start gap-2 text-sm font-semibold",
                feedback ? (feedback.ok === true ? "text-mint" : feedback.ok === false ? "text-miss-soft" : "text-white") : "text-white/70",
              )}
            >
              <FeedbackIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              {feedback?.text ?? defaultHint}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* Hành động khi xong */}
        <AnimatePresence>
          {showActions && (
            <motion.div
              initial={{ opacity: 0, y: 12, height: 0 }}
              animate={{ opacity: 1, y: 0, height: "auto" }}
              exit={{ opacity: 0, y: 12, height: 0 }}
              transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
              className="overflow-hidden"
              data-testid="lesson-actions"
            >
              <div className="mt-6 flex flex-wrap items-center gap-2.5 rounded-2xl border border-mint/25 bg-linear-to-r from-mint/15 via-white/5 to-transparent p-4">
                <span className="mr-1 inline-flex items-center gap-2 pl-1 text-sm font-bold text-mint">
                  <Sparkle className="size-4" /> {index + 1 >= LESSONS.length && done ? "Full 7/7 level, quá đỉnh!" : "Level up!"}
                </span>
                <button type="button" onClick={reset} className="btn btn-ghost-light px-3.5 py-1.5">
                  <RotateCcw className="size-4" aria-hidden /> Làm lại
                </button>
                {lesson.quiz && !quiz && (
                  <button type="button" onClick={startQuiz} className="btn btn-ghost-light px-3.5 py-1.5" data-testid="quiz-start">
                    <Headphones className="size-4" aria-hidden /> Câu đố nghe nốt
                  </button>
                )}
                {index + 1 < LESSONS.length && (
                  <button type="button" onClick={onNextLesson} disabled={!done} className="btn btn-mint group px-4 py-1.5" data-testid="next-lesson">
                    Bài tiếp theo
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Công cụ */}
        <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-white/10 pt-8 sm:gap-2.5">
          <button
            type="button"
            onClick={onToggleHints}
            aria-pressed={showHints}
            title="In chữ phím máy tính lên từng phím đàn"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition",
              showHints ? "bg-white text-brand" : "border border-white/25 text-white hover:bg-white/10",
            )}
          >
            <Keyboard className="size-3.5" aria-hidden />
            <span className="sm:hidden">Phím máy tính</span>
            <span className="max-sm:hidden">{showHints ? "Đang hiện phím máy tính" : "Hiện phím máy tính"}</span>
          </button>
          <button
            type="button"
            onClick={() => setCamera((c) => !c)}
            aria-pressed={camera}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition",
              camera ? "bg-mint text-brand" : "border border-white/25 text-white hover:bg-white/10",
            )}
          >
            <Camera className="size-3.5" aria-hidden />
            <span className="sm:hidden">{camera ? "Ẩn cam" : "Camera"}</span>
            <span className="max-sm:hidden">{camera ? "Ẩn camera" : "Tập với camera"}</span>
          </button>
          <button
            type="button"
            onClick={connectMidi}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition",
              midi.status === "connected" ? "bg-mint/20 text-mint ring-1 ring-mint/40" : "border border-white/25 text-white hover:bg-white/10",
            )}
          >
            <Piano className="size-3.5" aria-hidden />
            {midi.status === "connected"
              ? `MIDI: ${midi.name}`
              : midi.status === "none"
                ? "Chưa thấy đàn MIDI, cắm vào rồi bấm lại"
                : midi.status === "denied"
                  ? "MIDI bị chặn quyền"
                  : midi.status === "unsupported"
                    ? "Trình duyệt chưa hỗ trợ MIDI"
                    : <><span className="sm:hidden">MIDI</span><span className="max-sm:hidden">Kết nối đàn MIDI</span></>}
          </button>
          {showHints && (
            <span className="hidden text-[11px] leading-snug text-white/55 lg:inline" data-testid="key-hints-range">
              Phím trắng: hàng Q rồi hàng A (trái sang phải). Phím đen: hàng số, hoặc Shift + phím trắng. Phủ từ C3 đến C6.
            </span>
          )}
        </div>

        <AnimatePresence>{camera && <CameraPanel />}</AnimatePresence>

        {/* Mobile: nhảy nhanh giữa các quãng tám (bàn phím 37 phím phải cuộn ngang) */}
        <div className="mt-7 flex items-center justify-between gap-3 md:hidden">
          <span className="text-[11px] font-bold uppercase tracking-widest text-white/55">Chọn quãng</span>
          <div className="flex rounded-full border border-white/15 bg-white/5 p-0.5" role="group" aria-label="Chọn quãng tám">
            {[48, 60, 72].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => scrollPianoTo(m, "start")}
                className="rounded-full px-3 py-1.5 font-display text-xs font-bold text-white/85 transition-colors active:bg-mint active:text-brand"
              >
                C{m / 12 - 1}
              </button>
            ))}
          </div>
        </div>

        {/* Bàn phím */}
        <div ref={pianoScroller} className="scrollbar-none -mx-5 mt-3 overflow-x-auto overscroll-x-contain px-5 md:mx-0 md:mt-7 md:px-0">
          <div className="relative min-w-[820px] rounded-2xl bg-linear-to-b from-[#e9eeff] to-white px-3 pb-4 pt-20 md:pt-28 shadow-[inset_0_2px_0_rgba(255,255,255,0.8),0_30px_60px_-30px_rgba(0,0,0,0.6)]">
            <div aria-hidden className="absolute inset-x-3 top-3 flex items-center justify-between">
              <span className="font-display text-[11px] font-extrabold uppercase tracking-[0.3em] text-brand/40">Aurora · 37 keys</span>
              <span className="flex items-end gap-0.5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span
                    key={i}
                    className={cn("w-1 origin-bottom rounded-full bg-mint", Object.keys(active).length ? "animate-eq" : "")}
                    style={{ height: 14, animationDelay: `${i * 0.12}s`, transform: Object.keys(active).length ? undefined : "scaleY(0.3)" }}
                  />
                ))}
              </span>
            </div>
            <div className="relative h-[190px] md:h-[220px]">
              <div aria-hidden className="absolute inset-x-0 -top-2 h-1 rounded-full bg-linear-to-r from-mint via-azure to-mint opacity-70 shadow-[0_0_14px_rgba(23,224,188,0.7)]" />
              <PianoKeyboard low={48} high={84} active={active} guide={guide} showHints={showHints} onPress={(m, t) => noteOn(m, "pointer", t)} onRelease={noteOff} />
            </div>
          </div>
        </div>
        <p className="mt-5 text-xs leading-relaxed text-white/55">
          {quiz
            ? "Nghe nốt rồi bấm phím bạn nghĩ là đúng; bấm xong máy mới chỉ phím đúng."
            : rhythmDef
              ? "Bấm phím bất kỳ đúng lúc tiếng tick."
              : "Chỉ phím cần bấm tiếp theo được tô sáng, số trong vòng tròn là ngón nên dùng. Xanh = tay phải, cam = tay trái."}
        </p>
      </motion.div>
    </section>
  );
}

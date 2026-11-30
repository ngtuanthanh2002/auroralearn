"use client";

import { ArrowDown, ArrowRight, Camera, Check, CircleCheck, CircleX, Headphones, Info, LogOut, Play, RotateCcw, Sparkles, Trophy, Volume2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CameraPanel } from "@/components/camera/CameraPanel";
import { PageHero } from "@/components/layout/PageHero";
import { HandFigure } from "@/components/lessons/HandFigure";
import { LessonMap } from "@/components/lessons/LessonMap";
import { MiniKeyboard } from "@/components/lessons/MiniKeyboard";
import { StaffFigure } from "@/components/lessons/StaffFigure";
import { PianoKeyboard } from "@/components/piano/PianoKeyboard";
import { KeyHintsToggle, useKeyboardMapSync } from "@/components/practice/KeyHintsToggle";
import { usePianoEngine } from "@/hooks/usePianoEngine";
import { useAuth } from "@/lib/api/auth";
import { getToken } from "@/lib/api/client";
import { getLessonProgress, saveLessonProgress } from "@/lib/api/lessons";
import { getMetronome } from "@/lib/audio/metronome";
import { getPianoSampler } from "@/lib/audio/pianoSampler";
import type { NoteInputEvent } from "@/lib/input/types";
import { nowSeconds } from "@/lib/input/types";
import { chordKeys, LESSON_IDS, LESSONS, type Figure, type LessonKey } from "@/lib/lessons/basics";
import { isUnlocked, loadLocalProgress, localOnly, mergeProgress, nextLessonIndex, saveLocalProgress } from "@/lib/lessons/progress";
import { beatSchedule, matchTaps, rhythmPassed } from "@/lib/lessons/rhythm";
import { PAGE_HERO } from "@/lib/pageHeroes";
import { buildKeyboardLayout, formatNoteLabel } from "@/lib/music/notes";
import type { Hand } from "@/lib/song/types";
import { usePianoStore, type GuideKey } from "@/lib/state/pianoStore";

/**
 * Trang Học cơ bản. Khách góp ý 2026-10-22 (từng bước, mỗi phần một nền) và 2026-11-22 ("thú vị hơn thay vì mỗi chữ để
 * đọc; nên có hình ảnh, chỗ giới thiệu nốt để hình sheet; chia cấp độ, học xong bài 1 mới lên bài 2; nhiều phím xanh
 * không hiểu mục đích"). User chốt 2026-11-23: khóa cứng bài sau, thêm hai bài mới (nhịp và trường độ, bài hát đầu tiên).
 *
 * Bố cục:
 *   1. BẢN ĐỒ BÀI HỌC (LessonMap): 7 mốc, xong tô mint, khóa thì không bấm được.
 *   2. LÝ THUYẾT: các bước đánh số bên trái, HÌNH MINH HỌA của bước đang xem bên phải (khuông nhạc vẽ bằng OSMD, bàn
 *      tay SVG, hoặc bàn phím nhỏ SVG). Hình lý thuyết KHÔNG đụng tới bàn phím thực hành.
 *   3. THỰC HÀNH (nền navy): bài tập chuỗi nốt / hợp âm / gõ nhịp, bàn phím CHỈ tô phím cần bấm tiếp (và số ngón),
 *      hoàn thành thì ghi tiến độ (máy + máy chủ khi đã đăng nhập) và mở bài sau; câu đố nghe nốt là phần thưởng thêm.
 */

/** Dải phím của trang (khớp PianoKeyboard bên dưới). */
const LOW_MIDI = 48;
const HIGH_MIDI = 84;
const LAYOUT = buildKeyboardLayout(LOW_MIDI, HIGH_MIDI);

/** Camera thấy người học dùng khác ngón bài gợi ý: nhắc thêm vào lời nhận xét (không chặn bài tập). */
function fingerNote(ev: NoteInputEvent, want: LessonKey): string {
  if (ev.source !== "camera" || !ev.finger || ev.finger === want.finger) return "";
  return ` Camera thấy bạn dùng ngón ${ev.finger}, bài gợi ý ngón ${want.finger}.`;
}

/** Hợp âm bấm lần lượt (chuột chỉ bấm được một phím) vẫn được tính nếu đủ 3 nốt trong khoảng này. */
const CHORD_WINDOW_SEC = 2.5;
/** Câu đố: thời gian chờ trước khi phát nốt kế tiếp (ms). */
const QUIZ_NEXT_MS = 900;

/** Lời khen xoay vòng sau mỗi nốt đúng (giọng GenZ). */
/** Màu xoay vòng cho số bước (GenZ v2). */
const STEP_COLORS = ["bg-mint", "bg-flame", "bg-pink", "bg-grape text-white"];
const PRAISE = ["Chuẩn luôn!", "Mượt!", "Đỉnh!", "Ngon lành!", "Quá đã!", "Xịn sò!", "Bén!", "Đúng vibe!"];

const noteName = (k: LessonKey) => `${formatNoteLabel(k.midi, "both")} (ngón ${k.finger}, tay ${k.hand === "left" ? "trái" : "phải"})`;

function pickFrom(pool: readonly number[], avoid: number | null): number {
  const choices = pool.length > 1 && avoid !== null ? pool.filter((m) => m !== avoid) : pool;
  return choices[Math.floor(Math.random() * choices.length)];
}

interface RhythmState {
  phase: "countin" | "tapping" | "done";
  countIn: number[];
  targets: number[];
  taps: number[];
  /** Chỉ số phách đang tới (đếm vào: 0..countIn-1; gõ: 0..beats-1). */
  beat: number;
  offsets: (number | null)[] | null;
}

interface QuizState {
  round: number;
  target: number;
  prev: number | null;
  correct: number;
  /** Đã trả lời vòng này (đúng hoặc sai), chờ nốt kế. */
  answered: "right" | "wrong" | null;
  finished: boolean;
}

function FigureView({ figure, fallback, testId = "lesson-figure" }: { figure?: Figure; fallback: LessonKey[]; testId?: string }) {
  const f: Figure = figure ?? { kind: "keyboard", keys: fallback, low: 48, high: 84 };
  return (
    <figure className="rounded-[22px] border-2 border-brand bg-grape-soft p-2.5 shadow-[5px_5px_0_var(--brand)]" data-testid={testId} data-kind={f.kind}>
      <div className="flex items-center justify-between gap-2 px-2 pb-2.5 pt-1">
        <span className="hidden items-center gap-1.5 sm:flex" aria-hidden>
          <span className="size-2.5 rounded-full bg-[#ff8a80]" />
          <span className="size-2.5 rounded-full bg-[#ffd166]" />
          <span className="size-2.5 rounded-full bg-mint" />
        </span>
        <span className="sticker rotate-[2deg] bg-sun px-2.5 py-0.5 text-[10px] uppercase tracking-[0.14em]">Minh họa</span>
      </div>
      <div className="relative grid min-h-48 place-items-center overflow-hidden rounded-2xl border-2 border-brand bg-white px-3 py-5">
        <div aria-hidden className="bg-grid-light pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
        <div className="relative w-full">
          {f.kind === "staff" && <StaffFigure def={{ clef: f.clef, notes: f.notes }} className="min-h-28 rounded-lg bg-white p-2" />}
          {f.kind === "hand" && <HandFigure hand={f.hand} highlight={f.highlight} className="mx-auto h-44 w-auto" />}
          {f.kind === "keyboard" && <MiniKeyboard keys={f.keys} low={f.low} high={f.high} className="w-full rounded-lg bg-white p-2" />}
        </div>
      </div>
      {f.caption && <figcaption className="px-2 pb-1.5 pt-3.5 text-center text-[13px] font-bold text-brand">{f.caption}</figcaption>}
    </figure>
  );
}

export default function CoBanClient() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  // ---- Tiến độ: localStorage luôn, gộp với máy chủ khi đã đăng nhập ----
  const [completed, setCompleted] = useState<Set<string>>(() => new Set(loadLocalProgress()));
  const [syncError, setSyncError] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    (async () => {
      try {
        const { items } = await getLessonProgress();
        const server = items.map((i) => i.lessonId);
        const local = loadLocalProgress();
        const merged = mergeProgress(server, local);
        if (!alive) return;
        setCompleted(new Set(merged));
        saveLocalProgress(merged);
        setSyncError(false);
        for (const id of localOnly(server, local)) saveLessonProgress(id).catch(() => undefined);
      } catch {
        if (alive) setSyncError(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  const markCompleted = useCallback(
    (id: string, score?: number) => {
      const next = new Set(completed);
      next.add(id);
      setCompleted(next);
      saveLocalProgress(next);
      if (getToken()) saveLessonProgress(id, score).catch(() => setSyncError(true));
    },
    [completed],
  );

  // ---- Bài đang học ----
  const [lessonIdx, setLessonIdx] = useState(() => nextLessonIndex(LESSON_IDS, new Set(loadLocalProgress())));
  const lesson = LESSONS[lessonIdx];
  const lessonDone = completed.has(lesson.id);
  const [stepIdx, setStepIdx] = useState(0);
  const [chordId, setChordId] = useState(lesson.chords?.[0]?.id ?? "C");
  const [chordHand, setChordHand] = useState<Hand>("right");
  const [chordsDone, setChordsDone] = useState<Set<string>>(() => new Set());
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [rhythm, setRhythm] = useState<RhythmState | null>(null);
  const [quiz, setQuiz] = useState<QuizState | null>(null);
  const recent = useRef<{ midi: number; t: number }[]>([]);
  const timers = useRef<number[]>([]);
  const practiceRef = useRef<HTMLElement>(null);
  // Điện thoại: bàn phím 37 phím rộng hơn màn hình nên cuộn ngang; phím đàn chặn vuốt (touch-action: none) nên có nút nhảy quãng.
  const pianoScroller = useRef<HTMLDivElement>(null);
  const scrollPianoTo = (midi: number) => {
    const box = pianoScroller.current;
    if (!box || box.scrollWidth <= box.clientWidth + 4) return;
    const whiteBefore = LAYOUT.keys.filter((k) => !k.black && k.midi < midi).length;
    const whiteTotal = LAYOUT.keys.filter((k) => !k.black).length;
    box.scrollTo({ left: (whiteBefore / whiteTotal) * box.scrollWidth - 12, behavior: "smooth" });
  };
  useEffect(() => {
    // Mở trang trên điện thoại: đưa vùng Đô giữa (C4) vào giữa khung
    const box = pianoScroller.current;
    if (box && box.scrollWidth > box.clientWidth + 4) box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
  }, []);

  const chord = lesson.chords?.find((c) => c.id === chordId) ?? lesson.chords?.[0];
  const chordTarget = useMemo(() => (chord ? chordKeys(chord, chordHand) : null), [chord, chordHand]);
  const steps = lesson.exercise?.kind === "sequence" ? lesson.exercise.steps : null;
  const rhythmDef = lesson.exercise?.kind === "rhythm" ? lesson.exercise.def : null;
  // Camera chế độ Trên không: các nốt của bài tập (để chọn quãng tám của bàn phím trắng và tùy chọn "chỉ nốt trong bài").
  const cameraMidis = useMemo(
    () => [...new Set((chordTarget ?? steps ?? lesson.show).map((k) => k.midi))].sort((a, b) => a - b),
    [chordTarget, steps, lesson],
  );

  useKeyboardMapSync(48, null);

  const clearTimers = () => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current = [];
  };
  const later = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => clearTimers(), []);

  const reset = useCallback(() => {
    clearTimers();
    setStep(0);
    setDone(false);
    setFeedback(null);
    setRhythm(null);
    setQuiz(null);
    recent.current = [];
  }, []);

  // Đổi bài / hợp âm / tay: bắt đầu lại bài tập (gọi trong thao tác, không trong effect)
  const goLesson = (i: number) => {
    if (!isUnlocked(LESSON_IDS, completed, i)) return;
    setLessonIdx(i);
    setStepIdx(0);
    setChordsDone(new Set());
    setChordId(LESSONS[i].chords?.[0]?.id ?? "C");
    reset();
  };
  const pickChord = (id: string) => {
    setChordId(id);
    reset();
  };
  const pickHand = (h: Hand) => {
    setChordHand(h);
    reset();
  };

  // ---- Bàn phím thực hành: CHỈ tô phím cần bấm tiếp (không còn chấm minh họa lý thuyết) ----
  useEffect(() => {
    const store = usePianoStore.getState();
    const guide: Record<number, GuideKey> = {};
    if (quiz) {
      // Trong câu đố không gợi ý; trả lời xong thì chỉ phím đúng để người học đối chiếu.
      if (quiz.answered) guide[quiz.target] = {};
    } else if (!done) {
      if (chordTarget) for (const k of chordTarget) guide[k.midi] = { hand: k.hand, finger: k.finger };
      else if (steps && steps[step]) guide[steps[step].midi] = { hand: steps[step].hand, finger: steps[step].finger };
    }
    store.setHover({});
    store.setGuide(guide);
  }, [steps, step, chordTarget, done, quiz]);

  useEffect(() => () => usePianoStore.getState().clearAll(), []);

  // ---- Câu đố nghe nốt ----
  const playQuizNote = (midi: number) => getPianoSampler().play(midi, 1.2);
  const startQuiz = () => {
    if (!lesson.quiz) return;
    const target = pickFrom(lesson.quiz.pool, null);
    setQuiz({ round: 1, target, prev: null, correct: 0, answered: null, finished: false });
    later(200, () => playQuizNote(target));
  };
  const finishLesson = (score?: number) => {
    if (!lessonDone || score !== undefined) markCompleted(lesson.id, score);
  };

  const onNote = useCallback(
    (ev: NoteInputEvent) => {
      if (ev.type !== "noteon") return;
      // Câu đố: so với nốt vừa phát
      if (quiz && lesson.quiz) {
        if (quiz.answered || quiz.finished) return;
        const right = ev.midi === quiz.target;
        const correct = quiz.correct + (right ? 1 : 0);
        const last = quiz.round >= lesson.quiz.rounds;
        setQuiz({ ...quiz, correct, answered: right ? "right" : "wrong" });
        setFeedback(
          right
            ? { ok: true, text: `Chuẩn! Đó là ${formatNoteLabel(quiz.target, "both")}. Tai thính ghê.` }
            : { ok: false, text: `Bạn bấm ${formatNoteLabel(ev.midi, "both")}, còn nốt vừa phát là ${formatNoteLabel(quiz.target, "both")}.` },
        );
        const rounds = lesson.quiz.rounds;
        later(QUIZ_NEXT_MS, () => {
          if (last) {
            setQuiz((q) => (q ? { ...q, finished: true } : q));
            setFeedback({
              ok: correct >= Math.ceil(rounds / 2),
              text: `Câu đố xong: đúng ${correct}/${rounds} nốt. ${correct >= Math.ceil(rounds / 2) ? "Đôi tai này xịn đó!" : "Nghe thêm vài lượt là quen thôi."}`,
            });
            finishLesson(Math.round((correct / rounds) * 100));
          } else {
            const target = pickFrom(lesson.quiz!.pool, quiz.target);
            setQuiz({ round: quiz.round + 1, target, prev: quiz.target, correct, answered: null, finished: false });
            setFeedback(null);
            playQuizNote(target);
          }
        });
        return;
      }
      // Gõ nhịp: chỉ ghi thời điểm, chấm khi hết bài
      if (rhythmDef) {
        if (rhythm && rhythm.phase === "tapping") setRhythm({ ...rhythm, taps: [...rhythm.taps, nowSeconds()] });
        return;
      }
      if (done) return;
      if (chordTarget && chord) {
        recent.current = [...recent.current.filter((r) => ev.time - r.t <= CHORD_WINDOW_SEC), { midi: ev.midi, t: ev.time }];
        const got = new Set(recent.current.map((r) => r.midi));
        const missing = chordTarget.filter((k) => !got.has(k.midi));
        if (!chordTarget.some((k) => k.midi === ev.midi)) {
          setFeedback({ ok: false, text: `Bạn bấm ${formatNoteLabel(ev.midi, "both")}, nốt này không thuộc hợp âm ${chord.symbol}.` });
        } else if (missing.length === 0) {
          setDone(true);
          const nextDone = new Set(chordsDone);
          nextDone.add(chord.id);
          setChordsDone(nextDone);
          const need = lesson.chordsToComplete ?? 1;
          const enough = nextDone.size >= need;
          setFeedback({
            ok: true,
            text: `Chuẩn hợp âm ${chord.name} (${chord.symbol})!${enough ? " Đủ combo, qua màn rồi!" : ` Đã đúng ${nextDone.size}/${need} hợp âm, chọn hợp âm khác để tiếp.`}`,
          });
          if (enough) finishLesson();
        } else {
          setFeedback({ ok: true, text: `Ngon, còn thiếu: ${missing.map(noteName).join(", ")}.` });
        }
        return;
      }
      if (!steps) return;
      const want = steps[step];
      if (ev.midi === want.midi) {
        if (step + 1 >= steps.length) {
          setDone(true);
          setFeedback({ ok: true, text: `Hoàn thành bài tập! Slay quá 🎉${fingerNote(ev, want)}` });
          finishLesson();
        } else {
          setStep(step + 1);
          setFeedback({ ok: true, text: `${PRAISE[step % PRAISE.length]} Tiếp theo: ${noteName(steps[step + 1])}.${fingerNote(ev, want)}` });
        }
      } else {
        setFeedback({ ok: false, text: `Lệch xíu rồi: bạn bấm ${formatNoteLabel(ev.midi, "both")}, cần bấm ${noteName(want)}.` });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [quiz, lesson, rhythmDef, rhythm, done, chordTarget, chord, chordsDone, steps, step, lessonDone, markCompleted],
  );

  // onNote đổi sau mỗi bước; đưa cho engine một hàm ỔN ĐỊNH gọi qua ref để engine không phải gắn lại bàn phím.
  const onNoteRef = useRef(onNote);
  useEffect(() => {
    onNoteRef.current = onNote;
  });
  const stableOnNote = useCallback((ev: NoteInputEvent) => onNoteRef.current(ev), []);
  const { audioReady } = usePianoEngine({ onNote: stableOnNote });

  // ---- Gõ nhịp: lên lịch tiếng gõ và các mốc chuyển pha ----
  const startRhythm = () => {
    if (!rhythmDef) return;
    clearTimers();
    const start = nowSeconds() + 0.4;
    const sched = beatSchedule(start, rhythmDef);
    const metro = getMetronome();
    const now = nowSeconds();
    sched.countIn.forEach((t, i) => metro.click(i === 0, t - now));
    sched.targets.forEach((t, i) => metro.click(i % 4 === 0, t - now));
    setRhythm({ phase: "countin", countIn: sched.countIn, targets: sched.targets, taps: [], beat: 0, offsets: null });
    setFeedback(null);
    sched.countIn.forEach((t, i) => later((t - now) * 1000, () => setRhythm((r) => (r ? { ...r, phase: "countin", beat: i } : r))));
    sched.targets.forEach((t, i) => later((t - now) * 1000, () => setRhythm((r) => (r ? { ...r, phase: "tapping", beat: i } : r))));
    const end = sched.targets[sched.targets.length - 1] + rhythmDef.toleranceSec + 0.3;
    later((end - now) * 1000, () =>
      setRhythm((r) => {
        if (!r) return r;
        const offsets = matchTaps(r.taps, r.targets, rhythmDef.toleranceSec);
        const hits = offsets.filter((o) => o !== null).length;
        const passed = rhythmPassed(offsets);
        setFeedback({
          ok: passed,
          text: passed
            ? `Qua màn: trúng ${hits}/${offsets.length} phách. Cảm nhịp ổn áp ghê!`
            : `Trúng ${hits}/${offsets.length} phách, cần ít nhất ${Math.ceil(offsets.length * 0.75)}. Bấm Gõ lại để thử lần nữa nha.`,
        });
        if (passed) {
          setDone(true);
          finishLesson();
        }
        return { ...r, phase: "done", offsets };
      }),
    );
  };

  const lastTheory = stepIdx >= lesson.steps.length - 1;
  const theoryStep = lesson.steps[Math.min(stepIdx, lesson.steps.length - 1)];
  const goPractice = () => practiceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const nextUnlocked = lessonIdx + 1 < LESSONS.length && isUnlocked(LESSON_IDS, completed, lessonIdx + 1);
  const exerciseDone = done || lessonDone;

  // Tiến độ bài tập (thanh %), chỉ để hiển thị
  const progress = quiz && lesson.quiz
    ? (quiz.round - (quiz.answered || quiz.finished ? 0 : 1)) / lesson.quiz.rounds
    : chordTarget
      ? Math.min(1, chordsDone.size / (lesson.chordsToComplete ?? 1))
      : rhythm && rhythmDef
        ? rhythm.phase === "done" ? 1 : rhythm.phase === "tapping" ? (rhythm.beat + 1) / rhythmDef.beats : 0
        : steps
          ? done ? 1 : step / steps.length
          : 0;
  const shownProgress = lessonDone && !quiz && !rhythm && step === 0 && !done ? 1 : progress;
  const FeedbackIcon = feedback ? (feedback.ok ? CircleCheck : CircleX) : Info;

  return (
    <>
      <PageHero {...PAGE_HERO.coBan} />
      <div className="relative">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[40rem] bg-[radial-gradient(60%_50%_at_15%_0%,rgba(23,224,188,0.12),transparent_70%),radial-gradient(50%_45%_at_90%_10%,rgba(255,122,26,0.1),transparent_70%)]"
        />
        <div className="relative mx-auto flex w-full max-w-7xl flex-1 flex-col gap-20 px-5 py-14 md:gap-28 md:py-20">
          {/* KHỐI 1: bản đồ bài học */}
          <div>
            <LessonMap lessons={LESSONS} completed={completed} current={lessonIdx} onSelect={goLesson} />
            {syncError && (
              <p className="mt-2 text-xs text-amber-700" data-testid="lesson-sync-error">
                Chưa đồng bộ được tiến độ với máy chủ, tiến độ vẫn được lưu trên máy này.
              </p>
            )}
          </div>

          {/* KHỐI 2: lý thuyết theo bước + hình minh họa */}
          <section className="card overflow-hidden p-0" aria-labelledby="ly-thuyet">
            <div className="bg-grid-light relative overflow-hidden border-b-2 border-brand bg-sun-soft px-5 py-8 md:px-12 md:py-11">
              <div aria-hidden className="absolute -right-12 -top-16 hidden size-44 rounded-full border-2 border-brand bg-mint md:block" />
              <div aria-hidden className="absolute -bottom-8 right-40 hidden h-12 w-32 rotate-[-12deg] rounded-full border-2 border-brand bg-pink md:block" />
              <p className="kicker relative">
                Bài {lessonIdx + 1}/{LESSONS.length} · Lý thuyết
              </p>
              <h2 id="ly-thuyet" className="relative mt-4 font-display text-3xl font-extrabold leading-tight tracking-[-0.02em] text-ink md:text-[2.5rem]">
                {lesson.title}
              </h2>
              <p className="relative mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-muted">
                {lesson.tagline && (
                  <span className="sticker rotate-[-1.5deg] bg-flame">
                    <Sparkles className="size-3.5" aria-hidden /> {lesson.tagline}
                  </span>
                )}
                <span className="font-medium text-ink/70">{lesson.summary}</span>
                {lessonDone && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-mint/20 px-2.5 py-1 text-xs font-bold text-mint-ink">
                    <Check className="size-3" strokeWidth={3} aria-hidden /> Đã xong
                  </span>
                )}
              </p>
            </div>
            <div className="grid gap-10 px-5 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] md:gap-12 md:px-12 md:py-12">
              <ol className="flex flex-col gap-3 md:gap-4" aria-label="Các bước">
                {lesson.steps.map((s, i) => {
                  const current = i === stepIdx;
                  return (
                    <li key={s.title}>
                      <div
                        className={`relative overflow-hidden rounded-2xl border-2 transition-all duration-300 ${
                          current
                            ? "border-brand bg-sun-soft shadow-[5px_5px_0_var(--brand)]"
                            : "border-brand/20 bg-white hover:-translate-y-0.5 hover:border-brand hover:shadow-[3px_3px_0_var(--brand)]"
                        }`}
                      >
                        <button
                          onClick={() => setStepIdx(i)}
                          aria-current={current ? "step" : undefined}
                          aria-expanded={current}
                          className="flex w-full items-center gap-4 px-4 py-4 text-left md:gap-5 md:px-6 md:py-5"
                        >
                          <span
                            className={`grid size-10 shrink-0 place-items-center rounded-xl border-2 border-brand font-display text-sm font-extrabold text-brand ${
                              current ? `${STEP_COLORS[i % STEP_COLORS.length]} rotate-[-6deg] shadow-[2px_2px_0_var(--brand)]` : i < stepIdx ? "bg-brand text-white" : "bg-white"
                            }`}
                          >
                            {i < stepIdx && !current ? <Check className="size-4" aria-hidden strokeWidth={3} /> : String(i + 1).padStart(2, "0")}
                          </span>
                          <span className="min-w-0 flex-1 text-[15px] font-bold leading-snug text-ink md:text-base">
                            <span className="text-ink-muted">Bước {i + 1}:</span> {s.title}
                          </span>
                          {!current && <ArrowRight className="size-4 shrink-0 text-ink-muted" aria-hidden />}
                        </button>
                        {current && (
                          <div className="tab-fade">
                            <p className="px-4 pb-5 text-[15px] leading-[1.8] text-ink/80 md:pb-6 md:pl-[5.25rem] md:pr-6">{s.body}</p>
                            {/* Điện thoại: hình minh họa nằm ngay trong bước đang mở, khỏi phải cuộn tìm */}
                            <div className="px-3 pb-3 md:hidden">
                              <FigureView figure={s.figure} fallback={s.show ?? lesson.show} testId="lesson-figure-mobile" />
                            </div>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
                <li className="mt-4 flex flex-wrap items-center gap-3">
                  {lastTheory ? (
                    <button onClick={goPractice} className="btn-pill btn-mint flex-1 px-6 py-3 sm:flex-none">
                      Sang phần thực hành
                      <ArrowDown className="size-4" aria-hidden />
                    </button>
                  ) : (
                    <button
                      onClick={() => setStepIdx((i) => Math.min(i + 1, lesson.steps.length - 1))}
                      className="btn-pill btn-navy flex-1 px-6 py-3 sm:flex-none"
                    >
                      Bước tiếp theo
                      <ArrowRight className="size-4" aria-hidden />
                    </button>
                  )}
                  <span className="ml-auto hidden items-center gap-1.5 sm:flex" aria-hidden>
                    {lesson.steps.map((_, i) => (
                      <span key={i} className={`h-1.5 rounded-full transition-all duration-300 ${i === stepIdx ? "w-7 bg-mint" : i < stepIdx ? "w-2 bg-mint" : "w-2 bg-line"}`} />
                    ))}
                  </span>
                </li>
              </ol>
              <div className="hidden md:sticky md:top-24 md:block md:self-start">
                <FigureView figure={theoryStep.figure} fallback={theoryStep.show ?? lesson.show} />
              </div>
            </div>
          </section>

          {/* KHỐI 3: thực hành trên nền navy */}
          <section
            ref={practiceRef}
            className="relative isolate scroll-mt-24 overflow-hidden rounded-[28px] bg-stage px-5 py-8 text-on-stage shadow-[0_40px_100px_-40px_rgba(11,18,54,0.9)] md:px-12 md:py-12"
            aria-labelledby="thuc-hanh"
          >
            <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
              <div className="blob -left-56 -top-64 size-[44rem] [--blob:rgba(23,224,188,0.16)]" />
              <div className="blob -right-64 -top-20 size-[50rem] [--blob:rgba(47,75,216,0.38)]" />
              <div className="blob -bottom-72 left-1/3 size-[36rem] [--blob:rgba(255,122,26,0.12)]" />
              <div className="bg-grid-dark absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_70%)]" />
            </div>

            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="kicker kicker-on-dark">Thực hành · Level {lessonIdx + 1}</p>
                <h2 id="thuc-hanh" className="mt-3 font-display text-2xl font-extrabold text-white md:text-4xl">
                  {quiz ? "Câu đố nghe nốt" : chordTarget && chord ? `Bấm hợp âm ${chord.name} (${chord.symbol})` : rhythmDef ? "Gõ theo nhịp" : "Bài tập"}
                </h2>
              </div>
              {lessonDone && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-mint/15 px-3 py-1.5 text-xs font-bold text-mint ring-1 ring-mint/30" data-testid="lesson-done-badge">
                  <Trophy className="size-4" aria-hidden />
                  Đã hoàn thành bài này
                </span>
              )}
            </div>

            {/* Thanh tiến độ bài tập */}
            <div className="mt-7 flex items-center gap-4">
              <div className="h-4 flex-1 overflow-hidden rounded-full border-2 border-white/80 bg-white/10 p-0.5">
                <div
                  className="h-full rounded-full bg-[repeating-linear-gradient(135deg,#ffd23f_0_10px,#ffb800_10px_20px)] transition-[width] duration-500"
                  style={{ width: `${Math.round(shownProgress * 100)}%` }}
                />
              </div>
              <span className="sticker rotate-[3deg] bg-sun px-2.5 py-0.5">{Math.round(shownProgress * 100)}%</span>
            </div>

            {lesson.chords && !quiz && (
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn hợp âm">
                  {lesson.chords.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => pickChord(c.id)}
                      aria-pressed={c.id === chord?.id}
                      className={`inline-flex min-w-12 items-center justify-center gap-1 rounded-full border-2 px-3.5 py-1.5 font-display text-sm font-extrabold transition ${
                        c.id === chord?.id ? "rotate-[-3deg] border-brand bg-sun text-brand shadow-[3px_3px_0_var(--mint)]" : "border-white/30 text-white hover:bg-white/10"
                      }`}
                    >
                      {chordsDone.has(c.id) && <Check className="size-3.5" aria-hidden strokeWidth={3} />}
                      {c.symbol}
                    </button>
                  ))}
                </div>
                <div className="flex rounded-full border border-white/20 bg-white/5 p-0.5" role="group" aria-label="Chọn tay">
                  {(["right", "left"] as const).map((h) => (
                    <button
                      key={h}
                      onClick={() => pickHand(h)}
                      aria-pressed={chordHand === h}
                      className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${chordHand === h ? "bg-mint text-brand" : "text-white/80 hover:text-white"}`}
                    >
                      Tay {h === "right" ? "phải" : "trái"}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-semibold text-white/70">
                  Đúng {chordsDone.size}/{lesson.chordsToComplete ?? 1} hợp âm để qua màn
                </span>
              </div>
            )}

            <p className="mt-6 max-w-2xl text-base leading-[1.75] text-white/85">
              {quiz
                ? lesson.quiz?.prompt
                : chordTarget && chord
                  ? `Bấm ${chordTarget.map(noteName).join(", ")}. Bấm cùng lúc, hoặc lần lượt trong ${CHORD_WINDOW_SEC} giây.`
                  : lesson.exercise?.prompt}
            </p>

            {steps && !quiz && (
              <ol className="mt-5 flex flex-wrap gap-2" aria-label="Tiến độ bài tập">
                {steps.map((s, i) => {
                  const passed = i < step || done;
                  const now = i === step && !done;
                  return (
                    <li
                      key={i}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors duration-300 ${
                        passed
                          ? "border-2 border-mint bg-mint text-brand"
                          : now
                            ? "bob border-2 border-brand bg-sun text-brand shadow-[3px_3px_0_var(--mint)] [--bob-dur:1.2s] [--bob-r:0deg] [--bob-y:3px]"
                            : "border-2 border-white/15 bg-white/5 text-white/70"
                      }`}
                    >
                      {passed && <Check className="size-3" strokeWidth={3.5} aria-hidden />}
                      {formatNoteLabel(s.midi, "vi")}
                      <span className={`grid size-4 place-items-center rounded-full text-[10px] ${now ? "bg-brand text-mint" : "bg-black/20"}`}>{s.finger}</span>
                    </li>
                  );
                })}
              </ol>
            )}

            {rhythmDef && !quiz && (
              <div className="mt-6 flex flex-col gap-5" data-testid="rhythm-exercise">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-widest text-white/60">Đếm vào</span>
                    <ol className="flex gap-1.5" aria-label="Phách đếm vào">
                      {Array.from({ length: rhythmDef.countIn }, (_, i) => (
                        <li
                          key={i}
                          className={`size-5 rounded-full transition-transform ${rhythm && rhythm.phase === "countin" && rhythm.beat === i ? "scale-125 bg-mint" : rhythm && (rhythm.phase !== "countin" || rhythm.beat > i) ? "bg-white/50" : "bg-white/15"}`}
                        />
                      ))}
                    </ol>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-widest text-white/60">Gõ</span>
                    <ol className="flex gap-1.5" aria-label="Phách phải gõ">
                      {Array.from({ length: rhythmDef.beats }, (_, i) => {
                        const off = rhythm?.offsets?.[i];
                        const cls =
                          rhythm?.phase === "done"
                            ? off === null || off === undefined
                              ? "bg-missed/50"
                              : "bg-hit"
                            : rhythm && rhythm.phase === "tapping" && rhythm.beat === i
                              ? "scale-125 bg-mint shadow-[0_0_24px_rgba(23,224,188,0.9)]"
                              : rhythm && rhythm.phase === "tapping" && rhythm.beat > i
                                ? "bg-white/50"
                                : "bg-white/15";
                        return <li key={i} className={`size-7 rounded-full transition-transform ${cls}`} />;
                      })}
                    </ol>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={startRhythm}
                    disabled={!audioReady || (rhythm !== null && rhythm.phase !== "done")}
                    className="btn-pill btn-mint px-5 py-2.5 disabled:opacity-50"
                    data-testid="rhythm-start"
                  >
                    <Play className="size-4" aria-hidden />
                    {rhythm && rhythm.phase !== "done" ? "Đang gõ nhịp..." : rhythm ? "Gõ lại" : "Bắt đầu gõ nhịp"}
                  </button>
                  {!audioReady && <span className="text-xs text-white/70">Bấm một phím bất kỳ để bật âm thanh trước nha.</span>}
                </div>
              </div>
            )}

            {quiz && lesson.quiz && (
              <div className="mt-6 flex flex-wrap items-center gap-3" data-testid="quiz-panel">
                <span className="text-sm font-bold text-white">
                  Nốt {Math.min(quiz.round, lesson.quiz.rounds)}/{lesson.quiz.rounds} · đúng {quiz.correct}
                </span>
                {!quiz.finished && (
                  <button onClick={() => playQuizNote(quiz.target)} className="btn-pill btn-outline-light px-3.5 py-1.5" data-testid="quiz-replay">
                    <Volume2 className="size-4" aria-hidden />
                    Nghe lại
                  </button>
                )}
                <button onClick={() => setQuiz(null)} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-white/80 hover:bg-white/10">
                  <LogOut className="size-3.5" aria-hidden />
                  Thoát câu đố
                </button>
              </div>
            )}

            <p
              data-testid="lesson-feedback"
              className={`relative mt-6 flex min-h-6 w-fit max-w-full items-start gap-2 rounded-2xl rounded-bl-sm border-2 px-4 py-3 text-sm font-bold ${
                feedback ? (feedback.ok ? "border-mint bg-mint/10 text-mint" : "border-pink bg-pink/10 text-[#ffb4cf]") : "border-white/20 bg-white/5 text-white/75"
              }`}
            >
              <FeedbackIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {feedback?.text ??
                  (rhythmDef
                    ? "Bấm “Bắt đầu gõ nhịp” rồi gõ phím bất kỳ theo tiếng tick."
                    : audioReady
                      ? "Bấm phím để bắt đầu nào."
                      : "Bấm một phím bất kỳ để bật âm thanh rồi bắt đầu.")}
              </span>
            </p>

            {(exerciseDone || (quiz && quiz.finished)) && (
              <div
                className="tab-fade mt-6 flex flex-wrap items-center gap-2.5 rounded-2xl border-2 border-sun bg-sun/10 p-4"
                data-testid="lesson-actions"
              >
                <span className="sticker mr-1 rotate-[-3deg] bg-sun">
                  <Sparkles className="size-4" aria-hidden /> Level up!
                </span>
                <button onClick={reset} className="btn-pill btn-outline-light px-3.5 py-1.5">
                  <RotateCcw className="size-4" aria-hidden />
                  Làm lại
                </button>
                {lesson.quiz && !quiz && (
                  <button onClick={startQuiz} disabled={!audioReady} className="btn-pill btn-outline-light px-3.5 py-1.5 disabled:opacity-50" data-testid="quiz-start">
                    <Headphones className="size-4" aria-hidden />
                    Câu đố nghe nốt
                  </button>
                )}
                {lessonIdx + 1 < LESSONS.length ? (
                  <button onClick={() => goLesson(lessonIdx + 1)} disabled={!nextUnlocked} className="btn-pill btn-mint px-4 py-1.5 disabled:opacity-50" data-testid="next-lesson">
                    Bài tiếp theo
                    <ArrowRight className="size-4" aria-hidden />
                  </button>
                ) : (
                  <Link href="/learn/demo-ode-to-joy" className="btn-pill btn-flame px-4 py-1.5">
                    Tập trọn bài Ode to Joy
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                )}
              </div>
            )}

            <div className="mt-10 flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-8">
              <KeyHintsToggle />
              <button
                onClick={() => setShowCamera((v) => !v)}
                aria-pressed={showCamera}
                className={`toggle ${showCamera ? "toggle-on" : ""}`}
              >
                <Camera className="size-3.5" aria-hidden />
                {showCamera ? "Ẩn camera" : "Tập với camera"}
              </button>
            </div>
            {showCamera && (
              <div className="mt-5 w-full max-w-2xl rounded-2xl bg-surface p-3 text-ink">
                <CameraPanel layout={LAYOUT} songMidis={cameraMidis} compact />
              </div>
            )}
            <div className="mt-7 flex items-center justify-between gap-3 md:hidden">
              <span className="text-[11px] font-bold uppercase tracking-widest text-white/55">Chọn quãng</span>
              <div className="flex rounded-full border border-white/15 bg-white/5 p-0.5" role="group" aria-label="Chọn quãng tám">
                {[48, 60, 72].map((m) => (
                  <button key={m} type="button" onClick={() => scrollPianoTo(m)} className="rounded-full px-3.5 py-1.5 font-display text-xs font-bold text-white/85 active:bg-mint active:text-brand">
                    C{m / 12 - 1}
                  </button>
                ))}
              </div>
            </div>
            <div ref={pianoScroller} className="scrollbar-none -mx-5 mt-3 overflow-x-auto overscroll-x-contain px-5 md:mx-0 md:mt-6 md:px-0">
            <div className="relative min-w-[820px] rounded-2xl bg-linear-to-b from-[#e9eeff] to-white px-3 pb-4 pt-24 shadow-[inset_0_2px_0_rgba(255,255,255,0.8),0_30px_60px_-30px_rgba(0,0,0,0.6)] md:min-w-0">
              <span aria-hidden className="absolute left-4 top-3.5 font-display text-[11px] font-extrabold uppercase tracking-[0.3em] text-brand/40">
                Aurora · 37 keys
              </span>
              <div aria-hidden className="absolute inset-x-3 top-[5.25rem] h-1 rounded-full bg-linear-to-r from-mint via-azure to-flame opacity-70" />
              <PianoKeyboard lowMidi={LOW_MIDI} highMidi={HIGH_MIDI} height={190} />
            </div>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-white/55">
              {quiz
                ? "Nghe nốt rồi bấm phím bạn nghĩ là đúng; bấm xong máy mới chỉ phím đúng."
                : rhythmDef
                  ? "Bấm phím bất kỳ đúng lúc tiếng tick."
                  : "Chỉ phím cần bấm tiếp theo được tô sáng, số trong vòng tròn là ngón nên dùng. Xanh = tay phải, cam = tay trái."}
            </p>
          </section>
        </div>
      </div>
    </>
  );
}

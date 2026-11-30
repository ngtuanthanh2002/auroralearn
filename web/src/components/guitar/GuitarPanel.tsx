"use client";

import { ArrowDown, ArrowUp, Check, Minus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getGuitarSynth } from "@/lib/audio/guitarSynth";
import { findShape, loadGuitarDb, shapeMidiByString, type GuitarDb } from "@/lib/guitar/chordShapes";
import type { GuitarChordEvent, GuitarChordShape } from "@/lib/song/types";
import { ChordDiagram } from "./ChordDiagram";

interface GuitarPanelProps {
  events: readonly GuitarChordEvent[];
  /** Phách mạnh đầu mỗi ô nhịp - mẫu quạt căn theo đây. */
  downbeats: readonly number[];
  /** Độ dài một ô nhịp (giây) - dùng khi thời điểm vượt quá downbeat cuối. */
  barDur: number;
  getSongTime: () => number;
  /** Đồng hồ bài đang chạy. */
  playing: boolean;
}

interface StrumFeedback {
  id: number;
  text: string;
  tone: "good" | "ok" | "bad";
}

/** Dung sai chấm nhịp quạt (giây) - giá trị khởi điểm, cần tinh chỉnh. */
const STRUM_GOOD = 0.08;
const STRUM_OK = 0.16;

function lastIndexAtOrBefore(times: readonly number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t + 1e-9) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** Ô nhịp chứa t: [start, start + dur). */
export function barAt(downbeats: readonly number[], barDur: number, t: number): { index: number; start: number; dur: number } {
  if (downbeats.length === 0) {
    const index = Math.floor(t / barDur);
    return { index, start: index * barDur, dur: barDur };
  }
  const i = lastIndexAtOrBefore(downbeats, t);
  if (i < 0) {
    const k = Math.ceil((downbeats[0] - t) / barDur);
    return { index: -k, start: downbeats[0] - k * barDur, dur: barDur };
  }
  const next = downbeats[i + 1];
  if (next !== undefined) return { index: i, start: downbeats[i], dur: next - downbeats[i] };
  const extra = Math.floor((t - downbeats[i]) / barDur);
  return { index: i + extra, start: downbeats[i] + extra * barDur, dur: barDur };
}

export function GuitarPanel({ events, downbeats, barDur, getSongTime, playing }: GuitarPanelProps) {
  const [db, setDb] = useState<GuitarDb | null>(null);
  const [cursor, setCursor] = useState({ index: -1, bar: 0, slot: -1 });
  const [autoStrum, setAutoStrum] = useState(true);
  const [feedback, setFeedback] = useState<StrumFeedback | null>(null);
  const [stats, setStats] = useState({ good: 0, ok: 0, bad: 0 });

  useEffect(() => {
    let alive = true;
    void loadGuitarDb().then((d) => alive && setDb(d));
    return () => {
      alive = false;
    };
  }, []);

  const shapes: (GuitarChordShape | null)[] = useMemo(() => events.map((e) => e.shape ?? (db ? findShape(e.label, db) : null)), [events, db]);
  const eventStarts = useMemo(() => events.map((e) => e.start), [events]);

  const liveRef = useRef({ events, eventStarts, shapes, downbeats, barDur, getSongTime, playing, autoStrum });
  useEffect(() => {
    liveRef.current = { events, eventStarts, shapes, downbeats, barDur, getSongTime, playing, autoStrum };
  });

  // Theo dõi hợp âm & ô quạt hiện tại; tự quạt khi bật
  useEffect(() => {
    let raf = 0;
    let last = { index: -1, bar: 0, slot: -1 };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const l = liveRef.current;
      const t = l.getSongTime();
      const index = lastIndexAtOrBefore(l.eventStarts, t);
      const ev = l.events[index];
      const bar = barAt(l.downbeats, l.barDur, t);
      const pattern = ev?.strum ?? "";
      const slot = ev && t < ev.end && pattern ? Math.floor(((t - bar.start) / bar.dur) * pattern.length) : -1;
      if (index === last.index && slot === last.slot && bar.index === last.bar) return;
      last = { index, bar: bar.index, slot };
      setCursor(last);
      if (!l.playing || !l.autoStrum || !ev || slot < 0) return;
      const ch = pattern[slot];
      const shape = l.shapes[index];
      if ((ch === "D" || ch === "U") && shape) getGuitarSynth().strum(shapeMidiByString(shape.frets, shape.baseFret), ch);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Người chơi quạt: Space hoặc mũi tên xuống = quạt xuống, mũi tên lên = quạt lên
  useEffect(() => {
    let fid = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const dir = e.code === "ArrowUp" ? "U" : e.code === "ArrowDown" || e.code === "Space" ? "D" : null;
      if (!dir) return;
      e.preventDefault();
      const l = liveRef.current;
      const t = l.getSongTime();
      const index = lastIndexAtOrBefore(l.eventStarts, t + STRUM_OK);
      const shape = l.shapes[Math.max(0, index)];
      if (shape) getGuitarSynth().strum(shapeMidiByString(shape.frets, shape.baseFret), dir);
      if (!l.playing) return;

      // Ô quạt kỳ vọng gần nhất trong ô nhịp hiện tại và hai ô kề bên
      let best: { dt: number; ch: string } | null = null;
      const center = barAt(l.downbeats, l.barDur, t);
      for (const probe of [center.start - center.dur / 2, center.start + center.dur / 2, center.start + center.dur * 1.5]) {
        const bar = barAt(l.downbeats, l.barDur, probe);
        const ei = lastIndexAtOrBefore(l.eventStarts, bar.start + 1e-6);
        for (let i = Math.max(0, ei); i < l.events.length && l.events[i].start < bar.start + bar.dur; i++) {
          const ev = l.events[i];
          const pattern = ev.strum;
          if (!pattern) continue;
          const slotDur = bar.dur / pattern.length;
          for (let k = 0; k < pattern.length; k++) {
            const st = bar.start + k * slotDur;
            if (st < ev.start - 1e-6 || st >= ev.end) continue;
            const ch = pattern[k];
            if (ch !== "D" && ch !== "U") continue;
            const dt = t - st;
            if (!best || Math.abs(dt) < Math.abs(best.dt)) best = { dt, ch };
          }
        }
      }
      fid++;
      if (!best || Math.abs(best.dt) > STRUM_OK) {
        setFeedback({ id: fid, text: "Lạc nhịp", tone: "bad" });
        setStats((s) => ({ ...s, bad: s.bad + 1 }));
        return;
      }
      const ms = Math.round(Math.abs(best.dt) * 1000);
      const dirOk = best.ch === dir;
      if (Math.abs(best.dt) <= STRUM_GOOD && dirOk) {
        setFeedback({ id: fid, text: "Chuẩn nhịp!", tone: "good" });
        setStats((s) => ({ ...s, good: s.good + 1 }));
      } else {
        const when = best.dt < 0 ? `Sớm ${ms}ms` : `Muộn ${ms}ms`;
        setFeedback({ id: fid, text: dirOk ? when : `${when} · sai chiều quạt`, tone: "ok" });
        setStats((s) => ({ ...s, ok: s.ok + 1 }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const current = cursor.index >= 0 ? events[cursor.index] : undefined;
  const next = events[cursor.index + 1];
  const pattern = current?.strum ?? "";

  return (
    <div className="grid gap-4 p-4 md:grid-cols-[auto_1fr_auto] md:items-center md:p-6">
      <div className="flex justify-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={cursor.index}
            initial={{ opacity: 0, x: 24, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -24, scale: 0.95 }}
            transition={{ duration: 0.18 }}
          >
            <ChordDiagram label={current?.label ?? "-"} shape={cursor.index >= 0 ? shapes[cursor.index] : null} highlight />
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="flex flex-col gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Điệu quạt (một ô nhịp)</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {Array.from(pattern || "--------", (ch, k) => {
              const active = k === cursor.slot;
              return (
                <div
                  key={k}
                  className={`flex h-12 w-10 items-center justify-center rounded-lg border text-xl font-bold transition ${
                    active ? "scale-110 border-brand bg-brand/10 text-ink" : "border-line text-ink-muted"
                  }`}
                >
                  {ch === "D" ? <ArrowDown className="size-5" aria-label="Quạt xuống" /> : ch === "U" ? <ArrowUp className="size-5" aria-label="Quạt lên" /> : "·"}
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2 text-ink">
            <input type="checkbox" checked={autoStrum} onChange={(e) => setAutoStrum(e.target.checked)} />
            Tự quạt mẫu
          </label>
          <span className="text-ink-muted">
            Tự quạt: <kbd className="rounded bg-surface-2 px-1.5">Space</kbd>/<kbd className="rounded bg-surface-2 px-1.5"><ArrowDown className="inline-block size-3.5 align-[-0.15em]" aria-label="Mũi tên xuống" /></kbd> xuống ·{" "}
            <kbd className="rounded bg-surface-2 px-1.5"><ArrowUp className="inline-block size-3.5 align-[-0.15em]" aria-label="Mũi tên lên" /></kbd> lên
          </span>
          <span className="ml-auto text-xs text-ink-muted">
            <Check className="inline-block size-3.5 align-[-0.15em]" aria-label="Chuẩn nhịp" /> {stats.good} · <Minus className="inline-block size-3.5 align-[-0.15em]" aria-label="Lệch ít" /> {stats.ok} · <X className="inline-block size-3.5 align-[-0.15em]" aria-label="Lạc nhịp" /> {stats.bad}
          </span>
        </div>
        <div className="h-8">
          <AnimatePresence>
            {feedback && (
              <motion.span
                key={feedback.id}
                initial={{ opacity: 0, y: 8, scale: 0.8 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0 }}
                className={`inline-block rounded-full px-3 py-1 text-sm font-bold ${
                  feedback.tone === "good" ? "bg-emerald-400 text-white" : feedback.tone === "ok" ? "bg-amber-300 text-white" : "bg-rose-400 text-white"
                }`}
              >
                {feedback.text}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="flex flex-col items-center opacity-70">
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Tiếp theo</p>
        <ChordDiagram label={next?.label ?? "-"} shape={next ? shapes[cursor.index + 1] : null} size="sm" />
      </div>
    </div>
  );
}

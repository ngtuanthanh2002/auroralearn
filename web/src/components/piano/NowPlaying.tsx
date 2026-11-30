"use client";

import { AnimatePresence, motion } from "motion/react";
import { useMemo } from "react";
import { detectChordName } from "@/lib/music/chordName";
import { letterName, solfegeName } from "@/lib/music/notes";
import { colorForKey, usePianoStore } from "@/lib/state/pianoStore";

/** Hiển thị lớn nốt vừa nhấn + các nốt đang giữ + tên hợp âm. */
export function NowPlaying() {
  const active = usePianoStore((s) => s.active);
  const lastPress = usePianoStore((s) => s.lastPress);

  const held = useMemo(
    () =>
      Object.keys(active)
        .map(Number)
        .sort((a, b) => a - b),
    [active],
  );
  const chord = useMemo(() => detectChordName(held), [held]);
  const last = lastPress && active[lastPress.midi] ? lastPress : null;
  const lastColor = last ? colorForKey(active[last.midi]) : "var(--neutral-press)";

  return (
    <div className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
      <div className="card relative flex min-h-40 items-center justify-center overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-20 transition-colors duration-300"
          style={{ background: `radial-gradient(420px 180px at 50% 60%, ${lastColor}, transparent 70%)` }}
        />
        <AnimatePresence mode="popLayout">
          {last ? (
            <motion.div
              key={last.pressId}
              initial={{ opacity: 0, scale: 0.7, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 1.1, y: -8, transition: { duration: 0.18 } }}
              transition={{ type: "spring", stiffness: 480, damping: 28 }}
              className="relative text-center"
            >
              <div className="font-display text-6xl font-medium tracking-tight md:text-7xl" style={{ color: lastColor }}>
                {solfegeName(last.midi)}
              </div>
              <div className="mt-1 text-lg font-semibold text-ink">{letterName(last.midi)}</div>
            </motion.div>
          ) : (
            <motion.p key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="relative text-sm text-ink-muted">
              Nhấn một phím bất kỳ…
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <div className="card flex flex-col justify-between p-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Hợp âm</p>
          <AnimatePresence mode="wait">
            <motion.p
              key={chord ?? "none"}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              className="mt-1 font-display text-3xl"
            >
              {chord ?? <span className="text-ink-muted">-</span>}
            </motion.p>
          </AnimatePresence>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Đang giữ</p>
          <div className="mt-2 flex min-h-8 flex-wrap gap-1.5">
            {held.length === 0 && <span className="text-sm text-ink-muted">-</span>}
            {held.map((m) => (
              <span
                key={m}
                className="rounded-md px-2 py-1 text-xs font-semibold text-stone-950"
                style={{ background: colorForKey(active[m]) }}
              >
                {solfegeName(m)} {letterName(m)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

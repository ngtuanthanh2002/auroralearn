"use client";

import { AnimatePresence, motion } from "motion/react";
import { memo, useEffect, useMemo, useRef } from "react";
import { keyHint } from "@/lib/keymap";
import { buildKeyboardLayout, noteLabel, type KeyRect } from "@/lib/notes";

export interface ActiveInfo {
  id: number;
  color: string;
  finger?: number;
}
export interface GuideInfo {
  color: string;
  finger?: number;
}

const SPARKS = [
  { dx: "-26px", dy: "-46px" },
  { dx: "22px", dy: "-54px" },
  { dx: "-8px", dy: "-72px" },
  { dx: "34px", dy: "-30px" },
  { dx: "-38px", dy: "-24px" },
];

const Key = memo(function Key({
  rect,
  whiteCount,
  active,
  guide,
  showHint,
  onDown,
  onEnter,
}: {
  rect: KeyRect;
  whiteCount: number;
  active?: ActiveInfo;
  guide?: GuideInfo;
  showHint: boolean;
  onDown: (e: React.PointerEvent, midi: number) => void;
  onEnter: (e: React.PointerEvent, midi: number) => void;
}) {
  const black = rect.black;
  const hint = showHint ? keyHint(rect.midi) : null;
  const isC = rect.midi % 12 === 0;
  return (
    <div
      role="button"
      tabIndex={-1}
      aria-label={noteLabel(rect.midi, "both")}
      aria-pressed={!!active}
      data-midi={rect.midi}
      data-active={active ? "true" : "false"}
      data-guide={guide ? "true" : "false"}
      className={`piano-key ${black ? "piano-key--black" : "piano-key--white"}`}
      style={
        {
          left: `${(rect.x / whiteCount) * 100}%`,
          width: `${(rect.width / whiteCount) * 100}%`,
          "--key-color": active?.color ?? "transparent",
          "--guide-color": guide?.color ?? "var(--color-guide)",
        } as React.CSSProperties
      }
      onPointerDown={(e) => onDown(e, rect.midi)}
      onPointerEnter={(e) => onEnter(e, rect.midi)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {active && (
        <span key={active.id} aria-hidden>
          <span className="key-beam" />
          {SPARKS.map((s, i) => (
            <span key={i} className="spark" style={{ "--dx": s.dx, "--dy": s.dy, animationDelay: `${i * 18}ms` } as React.CSSProperties} />
          ))}
        </span>
      )}

      <AnimatePresence>
        {active && (
          <motion.span
            key={`label-${active.id}`}
            initial={{ opacity: 0, y: 10, scale: 0.6 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.9, transition: { duration: 0.25 } }}
            transition={{ type: "spring", stiffness: 520, damping: 26 }}
            className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold text-stage shadow-lg"
            style={{ bottom: "calc(100% + 14px)", background: active.color }}
          >
            {noteLabel(rect.midi, "both")}
            {active.finger ? <span className="ml-1 opacity-70">· ngón {active.finger}</span> : null}
          </motion.span>
        )}
      </AnimatePresence>

      {guide && (
        <span
          aria-hidden
          className={`pointer-events-none absolute left-1/2 z-10 grid -translate-x-1/2 place-items-center rounded-full font-display font-extrabold text-white shadow-md ${
            black ? "bottom-3 size-5 text-[10px]" : "bottom-12 size-6 text-[11px]"
          }`}
          style={{ background: guide.color }}
        >
          {!active && <span className="absolute inset-0 animate-ping-soft rounded-full" style={{ background: guide.color }} />}
          <span className="relative">{guide.finger ?? "•"}</span>
        </span>
      )}

      {!black && isC && (
        <span className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-[10px] font-bold text-amber-700">
          {noteLabel(rect.midi, "letter")}
        </span>
      )}
      {hint && (
        <span
          data-testid="key-hint"
          aria-hidden
          className={`pointer-events-none absolute left-1/2 z-[5] -translate-x-1/2 rounded px-1 text-[10px] font-bold leading-4 ${
            black ? "bottom-9 bg-white/90 text-stage" : "bottom-6 border border-line bg-white text-ink"
          } ${guide && black ? "hidden" : ""}`}
        >
          {hint}
        </span>
      )}
    </div>
  );
});

export function PianoKeyboard({
  low = 48,
  high = 84,
  active,
  guide,
  showHints,
  onPress,
  onRelease,
}: {
  low?: number;
  high?: number;
  active: Record<number, ActiveInfo>;
  guide: Record<number, GuideInfo>;
  showHints: boolean;
  onPress: (midi: number, time: number) => void;
  onRelease: (midi: number) => void;
}) {
  const { keys, whiteCount } = useMemo(() => buildKeyboardLayout(low, high), [low, high]);
  const pointers = useRef(new Map<number, number>());
  const pressRef = useRef(onPress);
  const releaseRef = useRef(onRelease);
  useEffect(() => {
    pressRef.current = onPress;
    releaseRef.current = onRelease;
  });

  useEffect(() => {
    const map = pointers.current;
    const up = (e: PointerEvent) => {
      const m = map.get(e.pointerId);
      if (m === undefined) return;
      map.delete(e.pointerId);
      releaseRef.current(m);
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      map.forEach((m) => releaseRef.current(m));
      map.clear();
    };
  }, []);

  const onDown = useMemo(
    () => (e: React.PointerEvent, midi: number) => {
      if (e.button !== 0) return;
      // bỏ capture ngầm của cảm ứng để vuốt qua các phím (glissando)
      (e.target as Element).releasePointerCapture?.(e.pointerId);
      pointers.current.set(e.pointerId, midi);
      pressRef.current(midi, e.timeStamp / 1000);
    },
    [],
  );
  const onEnter = useMemo(
    () => (e: React.PointerEvent, midi: number) => {
      const prev = pointers.current.get(e.pointerId);
      if (prev === undefined || prev === midi) return;
      // khi đang vuốt từ phím trắng sang phím đen (nằm đè), chỉ đổi khi thực sự vào phím khác
      releaseRef.current(prev);
      pointers.current.set(e.pointerId, midi);
      pressRef.current(midi, e.timeStamp / 1000);
    },
    [],
  );

  return (
    <div
      role="group"
      aria-label="Bàn phím piano"
      className="relative h-full w-full touch-pan-x select-none"
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        const m = pointers.current.get(e.pointerId);
        if (m !== undefined) {
          pointers.current.delete(e.pointerId);
          releaseRef.current(m);
        }
      }}
    >
      {keys.map((rect) => (
        <Key
          key={rect.midi}
          rect={rect}
          whiteCount={whiteCount}
          active={active[rect.midi]}
          guide={guide[rect.midi]}
          showHint={showHints}
          onDown={onDown}
          onEnter={onEnter}
        />
      ))}
    </div>
  );
}

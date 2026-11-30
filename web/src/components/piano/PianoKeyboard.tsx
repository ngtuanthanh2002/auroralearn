"use client";

import { AnimatePresence, motion } from "motion/react";
import { memo, useCallback, useMemo, useRef, type CSSProperties, type PointerEvent } from "react";
import { pianoKeyLabel } from "@/lib/input/computerKeyboard";
import { getInputBus } from "@/lib/input/sharedBus";
import { nowSeconds } from "@/lib/input/types";
import { buildKeyboardLayout, formatNoteLabel, isBlackKey, type KeyRect } from "@/lib/music/notes";
import { useKeyboardMapStore } from "@/lib/state/keyboardMapStore";
import { colorForKey, usePianoStore } from "@/lib/state/pianoStore";

interface PianoKeyboardProps {
  lowMidi?: number;
  highMidi?: number;
  /** Chiều cao phần phím (px). */
  height?: number;
  /** Cho phép bấm bằng chuột/cảm ứng. */
  interactive?: boolean;
  className?: string;
}

const SPARK_VECTORS = [
  { dx: "-26px", dy: "-46px" },
  { dx: "22px", dy: "-54px" },
  { dx: "-8px", dy: "-70px" },
  { dx: "34px", dy: "-30px" },
  { dx: "-38px", dy: "-24px" },
];

export function PianoKeyboard({ lowMidi = 48, highMidi = 84, height = 190, interactive = true, className }: PianoKeyboardProps) {
  const layout = useMemo(() => buildKeyboardLayout(lowMidi, highMidi), [lowMidi, highMidi]);
  const pointerNotes = useRef(new Map<number, number>());

  const midiFromPoint = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y);
    const keyEl = el instanceof HTMLElement ? el.closest<HTMLElement>("[data-midi]") : null;
    return keyEl ? Number(keyEl.dataset.midi) : null;
  };

  const setPointerNote = useCallback((pointerId: number, midi: number | null, pressure: number) => {
    const bus = getInputBus();
    const prev = pointerNotes.current.get(pointerId);
    if (prev === midi) return;
    const t = nowSeconds();
    if (prev !== undefined) bus.emit({ type: "noteoff", midi: prev, velocity: 0, time: t, source: "pointer" });
    if (midi === null) {
      pointerNotes.current.delete(pointerId);
    } else {
      pointerNotes.current.set(pointerId, midi);
      bus.emit({ type: "noteon", midi, velocity: pressure > 0 && pressure !== 0.5 ? pressure : 0.8, time: t, source: "pointer" });
    }
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setPointerNote(e.pointerId, midiFromPoint(e.clientX, e.clientY), e.pressure);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive || !pointerNotes.current.has(e.pointerId)) return;
    // Vuốt (glissando): đổi nốt khi ngón/chuột trượt sang phím khác.
    setPointerNote(e.pointerId, midiFromPoint(e.clientX, e.clientY), e.pressure);
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    setPointerNote(e.pointerId, null, 0);
  };

  const whiteCount = layout.whiteKeyCount;

  return (
    <div
      className={`piano ${className ?? ""}`}
      style={{ height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      role="group"
      aria-label="Bàn phím piano"
    >
      {layout.keys.map((k) => (
        <PianoKey key={k.midi} rect={k} whiteCount={whiteCount} />
      ))}
    </div>
  );
}

const PianoKey = memo(function PianoKey({ rect, whiteCount }: { rect: KeyRect; whiteCount: number }) {
  const active = usePianoStore((s) => s.active[rect.midi]);
  const guide = usePianoStore((s) => s.guide[rect.midi]);
  const hover = usePianoStore((s) => s.hover[rect.midi]);
  const labelStyle = usePianoStore((s) => s.labelStyle);
  // Chữ phím máy tính gõ ra nốt này (khách 19.09.26: "thao tác bàn phím trên máy tính khó nhớ quá").
  const keyHint = useKeyboardMapStore((s) => (s.showHints && !s.targets ? pianoKeyLabel(rect.midi, s.base) : null));

  const color = active ? colorForKey(active) : "transparent";
  const guideColor = guide?.hand === "left" ? "var(--hand-left)" : guide?.hand === "right" ? "var(--hand-right)" : "var(--guide)";
  const hoverColor = hover?.hand === "left" ? "var(--hand-left)" : "var(--hand-right)";
  const black = isBlackKey(rect.midi);
  const label = formatNoteLabel(rect.midi, labelStyle);

  const style = {
    left: `${(rect.x / whiteCount) * 100}%`,
    width: `${(rect.width / whiteCount) * 100}%`,
    "--key-color": color,
    "--guide-color": guideColor,
    "--hover-color": hoverColor,
  } as CSSProperties;

  return (
    <div
      data-midi={rect.midi}
      data-active={active ? "true" : "false"}
      data-guide={guide ? "true" : "false"}
      data-hover={hover ? "true" : "false"}
      className={`piano-key ${black ? "piano-key--black" : "piano-key--white"}`}
      style={style}
      aria-label={formatNoteLabel(rect.midi, "both")}
      aria-pressed={Boolean(active)}
    >
      {active && (
        <span key={active.pressId} aria-hidden>
          <span className="key-beam" />
          {SPARK_VECTORS.map((v, i) => (
            <span key={i} className="spark" style={{ "--dx": v.dx, "--dy": v.dy, animationDelay: `${i * 18}ms` } as CSSProperties} />
          ))}
        </span>
      )}

      {/* Nhãn nốt nổi lên khi nhấn */}
      <AnimatePresence>
        {active && label && (
          <motion.span
            key={`label-${active.pressId}`}
            initial={{ opacity: 0, y: 10, scale: 0.6 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.9, transition: { duration: 0.25 } }}
            transition={{ type: "spring", stiffness: 520, damping: 26 }}
            className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold text-stone-950 shadow-lg"
            style={{ bottom: "calc(100% + 12px)", background: color }}
          >
            {label}
            {active.finger ? <span className="ml-1 opacity-70">· ngón {active.finger}</span> : null}
          </motion.span>
        )}
      </AnimatePresence>

      {/* Nhãn cố định trên phím trắng (Đô được nhấn mạnh) */}
      {!black && labelStyle !== "none" && (
        <span
          className={`pointer-events-none absolute inset-x-0 bottom-2 text-center text-[10px] font-medium ${
            rect.midi % 12 === 0 ? "text-amber-800" : "text-ink-muted"
          }`}
        >
          {rect.midi % 12 === 0 ? formatNoteLabel(rect.midi, labelStyle === "vi" ? "vi" : "letter") : labelStyle === "letter" ? "" : ""}
        </span>
      )}

      {keyHint && (
        <span
          data-testid="key-hint"
          aria-hidden
          className={`pointer-events-none absolute left-1/2 z-[5] -translate-x-1/2 rounded px-1 text-[10px] font-bold leading-4 ${
            black ? "bottom-1.5 bg-white/90 text-stone-900" : "bottom-6 border border-line bg-surface text-ink"
          }`}
        >
          {keyHint.startsWith("Shift ") ? (
            // Phím đen chỉ bấm được bằng Shift + phím trắng: hai dòng nhỏ cho vừa bề ngang phím đen.
            <span className="flex flex-col items-center leading-[9px]">
              <span className="text-[7px] font-semibold">Shift</span>
              <span>{keyHint.slice(6)}</span>
            </span>
          ) : (
            keyHint
          )}
        </span>
      )}

      {hover && (
        <span
          data-testid="finger-badge"
          className="pointer-events-none absolute left-1/2 top-2 z-10 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full text-[10px] font-bold text-stone-950"
          style={{ background: hoverColor }}
        >
          {hover.finger}
        </span>
      )}
    </div>
  );
});

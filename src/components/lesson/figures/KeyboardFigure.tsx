"use client";

import { motion, useReducedMotion } from "motion/react";
import type { KeyNote } from "@/lib/lessons";
import { buildKeyboardLayout, noteLabel } from "@/lib/notes";

const W = 30;
const H = 132;
const HAND = {
  right: { solid: "#2f4bd8", soft: "#dbe2ff", glow: "rgba(47,75,216,0.35)" },
  left: { solid: "#f59e0b", soft: "#fdebc8", glow: "rgba(245,158,11,0.35)" },
};

export function KeyboardFigure({ keys, low, high, playing = -1 }: { keys: KeyNote[]; low: number; high: number; playing?: number }) {
  const reduce = useReducedMotion();
  const { keys: rects, whiteCount } = buildKeyboardLayout(low, high);
  const byMidi = new Map(keys.map((k, i) => [k.midi, { ...k, order: i }]));
  const playingMidi = playing >= 0 ? keys[playing]?.midi : undefined;
  const wide = whiteCount > 15;
  const width = whiteCount * W;
  const labelY = H + (whiteCount > 15 ? 24 : 18);

  const renderKey = (r: (typeof rects)[number]) => {
    const k = byMidi.get(r.midi);
    const x = r.x * W;
    const w = r.width * W;
    const h = r.black ? H * 0.62 : H;
    const c = k ? HAND[k.hand] : null;
    const isPlaying = playingMidi === r.midi;
    const fill = r.black ? (c ? c.solid : "#0b1236") : c ? c.soft : "#ffffff";
    return (
      <g key={r.midi}>
        <motion.rect
          x={x + (r.black ? 0 : 0.75)}
          y={0}
          width={w - (r.black ? 0 : 1.5)}
          height={h}
          rx={r.black ? 3 : 5}
          initial={false}
          animate={{ fill: isPlaying ? "#17e0bc" : fill, y: isPlaying ? 2 : 0 }}
          transition={{ duration: 0.25, delay: reduce || isPlaying ? 0 : (k?.order ?? 0) * 0.05 }}
          stroke={r.black ? "none" : "#c6cddf"}
          strokeWidth={1}
        />
        {!r.black && <rect x={x + 3} y={h - 7} width={w - 6} height={4} rx={2} fill="#000" opacity={0.04} />}
        {k && (
          <motion.g
            initial={reduce ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: isPlaying ? 1.25 : 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 18, delay: reduce || isPlaying ? 0 : 0.15 + k.order * 0.06 }}
            style={{ transformOrigin: `${x + w / 2}px ${h - (r.black ? 14 : 18)}px`, transformBox: "view-box" }}
          >
            <circle cx={x + w / 2} cy={h - (r.black ? 14 : 18)} r={r.black ? 8 : 10} fill={r.black ? "#fff" : c!.solid} />
            <text
              x={x + w / 2}
              y={h - (r.black ? 14 : 18)}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={r.black ? 10 : 12}
              fontWeight={800}
              fill={r.black ? c!.solid : "#fff"}
              fontFamily="var(--font-display)"
            >
              {k.finger}
            </text>
          </motion.g>
        )}
        {!r.black && (!wide || r.midi % 12 === 0) && (
          <text
            x={x + w / 2}
            y={labelY}
            textAnchor="middle"
            fontSize={wide ? 17 : 10.5}
            fontWeight={k ? 800 : 600}
            fill={k ? (k.hand === "left" ? "#b45309" : "#2f4bd8") : "#5b6480"}
            fontFamily="var(--font-be-vietnam)"
          >
            {wide ? noteLabel(r.midi, "letter") : noteLabel(r.midi, "vi")}
          </text>
        )}
      </g>
    );
  };

  return (
    <svg viewBox={`${wide ? -14 : -2} -2 ${width + (wide ? 28 : 4)} ${labelY + 8}`} className="h-auto w-full" role="img" aria-label="Bàn phím minh họa">
      {rects.filter((r) => !r.black).map(renderKey)}
      {rects.filter((r) => r.black).map(renderKey)}
    </svg>
  );
}

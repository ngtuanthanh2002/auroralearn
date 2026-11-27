"use client";

import { motion, useReducedMotion } from "motion/react";
import type { NoteType, StaffNote } from "@/lib/lessons";
import { noteLabel } from "@/lib/notes";

/** Khuông nhạc vẽ tay bằng SVG (thay cho thư viện render nhạc nặng nề). */

const GAP = 10; // khoảng cách giữa hai dòng kẻ
const BOTTOM = 92; // y của dòng kẻ dưới cùng
const LINE_W = 1.1;
const BEATS: Record<NoteType, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5 };

// pitch class → [chỉ số chữ cái C=0..B=6, có dấu thăng?]
const PC: Array<[number, boolean]> = [
  [0, false], [0, true], [1, false], [1, true], [2, false], [3, false],
  [3, true], [4, false], [4, true], [5, false], [5, true], [6, false],
];

function staffPos(midi: number, clef: "treble" | "bass") {
  const [letter, sharp] = PC[((midi % 12) + 12) % 12];
  const dia = (Math.floor(midi / 12) - 1) * 7 + letter;
  const bottomDia = clef === "treble" ? 30 : 18; // E4 | G2
  return { pos: dia - bottomDia, sharp };
}

const yOf = (pos: number) => BOTTOM - pos * (GAP / 2);

function Sharp({ x, y }: { x: number; y: number }) {
  return (
    <g stroke="currentColor" strokeLinecap="round">
      <line x1={x - 2} y1={y - 9} x2={x - 2} y2={y + 10} strokeWidth={1.1} />
      <line x1={x + 2.4} y1={y - 10} x2={x + 2.4} y2={y + 9} strokeWidth={1.1} />
      <line x1={x - 4.8} y1={y - 2.2} x2={x + 5.2} y2={y - 4.6} strokeWidth={2.6} />
      <line x1={x - 4.8} y1={y + 4.4} x2={x + 5.2} y2={y + 2} strokeWidth={2.6} />
    </g>
  );
}

export function StaffFigure({ clef, notes, playing = -1 }: { clef: "treble" | "bass"; notes: StaffNote[]; playing?: number }) {
  const reduce = useReducedMotion();
  const hasLabels = notes.some((n) => n.label);
  const maxLabel = Math.max(0, ...notes.map((n) => (n.label ?? noteLabel(n.midi, "vi")).length));
  const step = Math.max(34, maxLabel * 5.4 + 10);
  const startX = 84;

  // Vị trí x, vạch nhịp
  let beat = 0;
  const xs: number[] = [];
  const bars: number[] = [];
  let x = startX;
  notes.forEach((n, i) => {
    xs.push(x);
    beat += BEATS[n.type ?? "quarter"];
    x += step;
    if (beat >= 4 && i < notes.length - 1) {
      bars.push(x - step / 2 + 4);
      x += 8;
      beat = 0;
    }
  });
  const endX = x - step / 2 + 22;
  const lines = [0, 2, 4, 6, 8];

  return (
    <svg viewBox={`0 0 ${endX + 6} 136`} className="h-auto w-full text-ink" role="img" aria-label="Khuông nhạc minh họa">
      {lines.map((p) => (
        <line key={p} x1={4} x2={endX} y1={yOf(p)} y2={yOf(p)} stroke="currentColor" strokeWidth={LINE_W} opacity={0.75} />
      ))}
      <line x1={4} x2={4} y1={yOf(8)} y2={yOf(0)} stroke="currentColor" strokeWidth={LINE_W} />

      {/* Khóa nhạc (Noto Music: em = 4 khoảng kẻ, baseline trên dòng kẻ dưới cùng; đã đo bằng canvas) */}
      <text x={clef === "treble" ? 9 : 10} y={yOf(0)} fontSize={GAP * 4} fontFamily="var(--font-music)" fill="currentColor">
        {clef === "treble" ? "\u{1D11E}" : "\u{1D122}"}
      </text>

      {/* Số chỉ nhịp 4/4 */}
      <g fontFamily="var(--font-display)" fontWeight={800} fontSize={GAP * 2.2} textAnchor="middle" fill="currentColor">
        <text x={56} y={yOf(4) - 1.5}>4</text>
        <text x={56} y={yOf(0) - 1.5}>4</text>
      </g>

      {bars.map((bx) => (
        <line key={bx} x1={bx} x2={bx} y1={yOf(8)} y2={yOf(0)} stroke="currentColor" strokeWidth={LINE_W} />
      ))}
      <line x1={endX - 5} x2={endX - 5} y1={yOf(8)} y2={yOf(0)} stroke="currentColor" strokeWidth={LINE_W} />
      <line x1={endX - 1.5} x2={endX - 1.5} y1={yOf(8)} y2={yOf(0)} stroke="currentColor" strokeWidth={3.5} />

      {notes.map((n, i) => {
        const { pos, sharp } = staffPos(n.midi, clef);
        const type = n.type ?? "quarter";
        const cx = xs[i];
        const cy = yOf(pos);
        const up = pos < 4;
        const hollow = type === "whole" || type === "half";
        const active = i === playing;
        const color = active ? "#0d9488" : "currentColor";
        const ledgers: number[] = [];
        for (let q = -2; q >= pos; q -= 2) ledgers.push(q);
        for (let q = 10; q <= pos; q += 2) ledgers.push(q);
        const stemX = up ? cx + 5.6 : cx - 5.6;
        const stemEnd = up ? cy - 34 : cy + 34;
        const label = n.label ?? noteLabel(n.midi, "vi");
        return (
          <motion.g
            key={i}
            initial={reduce ? false : { opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: reduce ? 0 : 0.08 + i * 0.05, ease: [0.16, 1, 0.3, 1] }}
            style={{ color }}
          >
            {active && <circle cx={cx} cy={cy} r={13} fill="#17e0bc" opacity={0.3} />}
            {ledgers.map((q) => (
              <line key={q} x1={cx - 10} x2={cx + 10} y1={yOf(q)} y2={yOf(q)} stroke="currentColor" strokeWidth={LINE_W} />
            ))}
            {sharp && <Sharp x={cx - 16} y={cy} />}
            <ellipse
              cx={cx}
              cy={cy}
              rx={type === "whole" ? 7.2 : 6.3}
              ry={type === "whole" ? 5 : 4.6}
              transform={type === "whole" ? undefined : `rotate(-20 ${cx} ${cy})`}
              fill={hollow ? "#fff" : "currentColor"}
              stroke="currentColor"
              strokeWidth={hollow ? (type === "whole" ? 2.4 : 1.8) : 0}
            />
            {type !== "whole" && <line x1={stemX} x2={stemX} y1={cy + (up ? -1 : 1)} y2={stemEnd} stroke="currentColor" strokeWidth={1.3} />}
            {type === "eighth" &&
              (up ? (
                <path d={`M${stemX} ${stemEnd} c 1 7 11 10 8 22 c 0 -9 -6 -12 -8 -13 z`} fill="currentColor" />
              ) : (
                <path d={`M${stemX} ${stemEnd} c 1 -7 11 -10 8 -22 c 0 9 -6 12 -8 13 z`} fill="currentColor" />
              ))}
            <text
              x={cx}
              y={126}
              textAnchor="middle"
              fontSize={hasLabels ? 9.5 : 10}
              fontWeight={active ? 800 : 600}
              fill={active ? "#0d9488" : "#5b6480"}
              fontFamily="var(--font-be-vietnam)"
            >
              {label}
            </text>
          </motion.g>
        );
      })}
    </svg>
  );
}

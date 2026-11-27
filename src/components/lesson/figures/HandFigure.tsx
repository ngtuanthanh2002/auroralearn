"use client";

import { motion, useReducedMotion } from "motion/react";
import type { Hand } from "@/lib/lessons";

/**
 * Bàn tay "hologram" nhìn từ trên xuống, đánh số ngón 1–5.
 * Tay phải: ngón cái (1) bên trái. Tay trái: lật gương, ngón út (5) bên trái.
 */
const FINGERS = [
  // finger, x, y-top, length, width, rotate
  { f: 2, x: 92, top: 38, len: 96, w: 24, rot: -4 },
  { f: 3, x: 120, top: 26, len: 108, w: 25, rot: 0 },
  { f: 4, x: 148, top: 36, len: 98, w: 24, rot: 4 },
  { f: 5, x: 174, top: 62, len: 74, w: 21, rot: 9 },
];

const PALETTE = {
  right: { a: "#eef2ff", b: "#bccaff", stroke: "#2f4bd8", badge: "#2f4bd8", glow: "#4f7bff" },
  left: { a: "#fff6e6", b: "#fcd59a", stroke: "#d97706", badge: "#f59e0b", glow: "#f59e0b" },
};

export function HandFigure({ hand, highlight, playingFinger }: { hand: Hand; highlight?: number[]; playingFinger?: number | null }) {
  const reduce = useReducedMotion();
  const pal = PALETTE[hand];
  const mirror = hand === "left";
  const id = `hand-${hand}`;
  // vị trí đầu ngón (đã tính gương) để đặt số không bị lật
  const tip = (f: number) => {
    if (f === 1) return { x: mirror ? 240 - 44 : 44, y: 148 };
    const d = FINGERS.find((x) => x.f === f)!;
    const a = (d.rot * Math.PI) / 180;
    const reach = d.len - 14;
    const cx = d.x + d.w / 2 + reach * Math.sin(a);
    const cy = d.top + d.len - reach * Math.cos(a);
    return { x: mirror ? 240 - cx : cx, y: cy };
  };
  const isHi = (f: number) => !highlight || highlight.includes(f);

  return (
    <svg viewBox="0 0 240 280" className="mx-auto h-56 w-auto" role="img" aria-label={`Tay ${hand === "left" ? "trái" : "phải"} với số ngón`}>
      <defs>
        <linearGradient id={`${id}-skin`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={pal.a} />
          <stop offset="1" stopColor={pal.b} />
        </linearGradient>
        <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>

      <g transform={mirror ? "translate(240 0) scale(-1 1)" : undefined}>
        {/* bóng phát sáng */}
        <ellipse cx="128" cy="200" rx="84" ry="60" fill={pal.glow} opacity="0.18" filter={`url(#${id}-glow)`} />
        {/* Ngón cái */}
        <g transform="rotate(-38 86 214)">
          <motion.g animate={{ y: playingFinger === 1 ? 6 : 0 }} transition={{ type: "spring", stiffness: 500, damping: 20 }}>
            <rect x="74" y="140" width="26" height="82" rx="13" fill={`url(#${id}-skin)`} stroke={pal.stroke} strokeWidth="2" />
            <rect x="80" y="146" width="12" height="9" rx="4" fill="#fff" opacity=".7" />
          </motion.g>
        </g>
        {/* Lòng bàn tay */}
        <path
          d="M82 120 C82 108 194 104 196 124 L200 214 C200 250 170 270 136 270 C100 270 80 250 80 214 Z"
          fill={`url(#${id}-skin)`}
          stroke={pal.stroke}
          strokeWidth="2"
        />
        <path d="M100 236 C116 248 150 250 176 236" fill="none" stroke={pal.stroke} strokeOpacity=".25" strokeWidth="2" strokeLinecap="round" />
        {/* 4 ngón còn lại */}
        {FINGERS.map((d, i) => (
          <motion.g
            key={d.f}
            animate={
              playingFinger === d.f
                ? { y: 6, scaleY: 0.96 }
                : reduce || highlight
                  ? { y: 0, scaleY: 1 }
                  : { y: [0, 0, 5, 0, 0], scaleY: 1 }
            }
            transition={
              playingFinger === d.f || reduce || highlight
                ? { type: "spring", stiffness: 500, damping: 20 }
                : { duration: 2.6, repeat: Infinity, delay: i * 0.18 + 0.2, times: [0, 0.35, 0.45, 0.55, 1] }
            }
            style={{ transformOrigin: `${d.x + d.w / 2}px ${d.top + d.len}px`, transformBox: "view-box" }}
          >
            <rect
              x={d.x}
              y={d.top}
              width={d.w}
              height={d.len}
              rx={d.w / 2}
              transform={`rotate(${d.rot} ${d.x + d.w / 2} ${d.top + d.len})`}
              fill={`url(#${id}-skin)`}
              stroke={pal.stroke}
              strokeWidth="2"
            />
            <rect
              x={d.x + 6}
              y={d.top + 6}
              width={d.w - 12}
              height="9"
              rx="4"
              transform={`rotate(${d.rot} ${d.x + d.w / 2} ${d.top + d.len})`}
              fill="#fff"
              opacity=".75"
            />
          </motion.g>
        ))}
      </g>

      {/* Số ngón (không lật) */}
      {[1, 2, 3, 4, 5].map((f, i) => {
        const p = tip(f);
        const hi = isHi(f);
        const playing = playingFinger === f;
        return (
          <motion.g
            key={f}
            initial={reduce ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: playing ? 1.3 : 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 16, delay: reduce || playing ? 0 : 0.2 + i * 0.08 }}
            style={{ transformOrigin: `${p.x}px ${p.y}px`, transformBox: "view-box" }}
          >
            {(hi || playing) && <circle cx={p.x} cy={p.y} r="17" fill={playing ? "#17e0bc" : pal.badge} opacity=".25" />}
            <circle cx={p.x} cy={p.y} r="12" fill={playing ? "#17e0bc" : hi ? pal.badge : "#fff"} stroke={pal.stroke} strokeWidth={hi ? 0 : 1.5} />
            <text
              x={p.x}
              y={p.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="13"
              fontWeight="800"
              fill={playing ? "#0e186f" : hi ? "#fff" : pal.stroke}
              fontFamily="var(--font-display)"
            >
              {f}
            </text>
          </motion.g>
        );
      })}
    </svg>
  );
}

"use client";

import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";

const GLYPHS = ["♪", "♫", "✦", "♬", "✺", "●", "■"];
const COLORS = ["#17e0bc", "#7cf5dd", "#4f7bff", "#8fb0ff", "#ffffff", "#ffd166"];

function makeParts(seed: number) {
  // giả ngẫu nhiên theo seed để render ổn định
  let s = seed * 9301 + 49297;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  return Array.from({ length: 42 }, (_, i) => {
    const angle = -Math.PI / 2 + (rnd() - 0.5) * Math.PI * 1.4;
    const dist = 140 + rnd() * 260;
    return {
      i,
      glyph: GLYPHS[Math.floor(rnd() * GLYPHS.length)],
      color: COLORS[Math.floor(rnd() * COLORS.length)],
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      rot: (rnd() - 0.5) * 540,
      size: 16 + rnd() * 18,
      delay: rnd() * 0.12,
    };
  });
}

/** Pháo giấy nốt nhạc khi qua bài. Đổi `seed` để bắn lại. */
export function Confetti({ seed }: { seed: number }) {
  const reduce = useReducedMotion();
  const parts = useMemo(() => makeParts(seed), [seed]);

  if (reduce || seed === 0) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/3 z-40">
      {parts.map((p) => (
        <motion.span
          key={`${seed}-${p.i}`}
          className="absolute font-bold"
          style={{ color: p.color, fontSize: p.size, textShadow: `0 0 12px ${p.color}` }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4, rotate: 0 }}
          animate={{ x: p.x, y: [0, p.y, p.y + 160], opacity: [1, 1, 0], scale: 1, rotate: p.rot }}
          transition={{ duration: 1.6, delay: p.delay, ease: [0.16, 1, 0.3, 1], times: [0, 0.55, 1] }}
        >
          {p.glyph}
        </motion.span>
      ))}
    </div>
  );
}

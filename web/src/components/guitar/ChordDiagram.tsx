"use client";

import { motion } from "motion/react";
import type { GuitarChordShape } from "@/lib/song/types";

interface ChordDiagramProps {
  label: string;
  shape: GuitarChordShape | null;
  size?: "lg" | "sm";
  highlight?: boolean;
}

const STRINGS = 6;
const FRETS = 4;

/** Sơ đồ hợp âm: dây 6 (E trầm) bên trái → dây 1 bên phải, phím 1 ở trên. */
export function ChordDiagram({ label, shape, size = "lg", highlight = false }: ChordDiagramProps) {
  const W = size === "lg" ? 180 : 110;
  const H = size === "lg" ? 220 : 136;
  const padX = W * 0.16;
  const top = H * 0.24;
  const bottom = H * 0.94;
  const gapX = (W - padX * 2) / (STRINGS - 1);
  const gapY = (bottom - top) / FRETS;
  const dotR = Math.min(gapX, gapY) * 0.36;
  const color = highlight ? "#22d3ee" : "#a5b4fc";

  return (
    <div className="flex flex-col items-center">
      <p className={`${size === "lg" ? "text-3xl" : "text-lg"} font-extrabold`} style={highlight ? { color, textShadow: `0 0 18px ${color}` } : undefined}>
        {label}
      </p>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="mt-1">
        {!shape ? (
          <text x={W / 2} y={H / 2} textAnchor="middle" fill="#64748b" fontSize={12}>
            {label === "N" ? "Nghỉ" : "Chưa có thế bấm"}
          </text>
        ) : (
          <>
            {/* phím đàn */}
            {Array.from({ length: FRETS + 1 }, (_, i) => (
              <line
                key={`f${i}`}
                x1={padX}
                x2={W - padX}
                y1={top + i * gapY}
                y2={top + i * gapY}
                stroke={i === 0 && shape.baseFret === 1 ? "#e2e8f0" : "#475569"}
                strokeWidth={i === 0 && shape.baseFret === 1 ? 4 : 1.5}
              />
            ))}
            {/* dây */}
            {Array.from({ length: STRINGS }, (_, s) => (
              <line key={`s${s}`} x1={padX + s * gapX} x2={padX + s * gapX} y1={top} y2={bottom} stroke="#94a3b8" strokeWidth={1 + (STRINGS - s) * 0.25} />
            ))}
            {shape.baseFret > 1 && (
              <text x={padX - 8} y={top + gapY * 0.62} textAnchor="end" fill="#cbd5e1" fontSize={size === "lg" ? 13 : 10} fontWeight={700}>
                {shape.baseFret}fr
              </text>
            )}
            {/* chặn */}
            {shape.barres.map((b) => {
              const strings = shape.frets.map((f, i) => (f === b ? i : -1)).filter((i) => i >= 0);
              if (strings.length < 2) return null;
              const x1 = padX + Math.min(...strings) * gapX;
              const x2 = padX + Math.max(...strings) * gapX;
              const y = top + (b - 0.5) * gapY;
              return <rect key={`b${b}`} x={x1 - dotR} y={y - dotR} width={x2 - x1 + dotR * 2} height={dotR * 2} rx={dotR} fill={color} />;
            })}
            {shape.frets.map((f, s) => {
              const x = padX + s * gapX;
              if (f < 0)
                return (
                  <text key={`m${s}`} x={x} y={top - 8} textAnchor="middle" fill="#fb7185" fontSize={size === "lg" ? 14 : 10} fontWeight={700}>
                    ×
                  </text>
                );
              if (f === 0) return <circle key={`m${s}`} cx={x} cy={top - 12} r={dotR * 0.55} fill="none" stroke="#34d399" strokeWidth={2} />;
              return (
                <motion.g key={`d${s}-${f}`} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 22, delay: s * 0.02 }}>
                  <circle cx={x} cy={top + (f - 0.5) * gapY} r={dotR} fill={color} />
                  {shape.fingers[s] > 0 && size === "lg" && (
                    <text x={x} y={top + (f - 0.5) * gapY + 4} textAnchor="middle" fill="#0f172a" fontSize={11} fontWeight={800}>
                      {shape.fingers[s]}
                    </text>
                  )}
                </motion.g>
              );
            })}
          </>
        )}
      </svg>
    </div>
  );
}

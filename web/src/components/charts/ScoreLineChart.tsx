"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export interface ScorePoint {
  /** Nhãn thời gian hiển thị (ví dụ ngày). */
  label: string;
  /** Tên bài - hiện trong tooltip. */
  detail: string;
  /** 0..100 */
  value: number;
}

const SERIES = "#2f4bd8"; // slot 1 (light), đã validate bằng validate_palette.js trên nền sáng (2026-09-16)
const SURFACE = "#ffffff";
const HEIGHT = 220;
const PAD = { top: 12, right: 16, bottom: 28, left: 36 };
const TICKS = [0, 25, 50, 75, 100];

/** Một series điểm số theo buổi tập: đường 2px, điểm r=4 có vòng 2px màu nền, crosshair + tooltip, điều khiển bằng phím ←/→. */
export function ScoreLineChart({ points, title }: { points: readonly ScorePoint[]; title: string }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => setWidth(Math.max(280, entries[0].contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length <= 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (v: number) => PAD.top + (1 - v / 100) * plotH;
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const idx = points.length <= 1 ? 0 : Math.round(((px - PAD.left) / plotW) * (points.length - 1));
    setActive(Math.max(0, Math.min(points.length - 1, idx)));
  };

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    if (e.key === "ArrowRight") setActive((a) => Math.min(points.length - 1, (a ?? -1) + 1));
    else if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? points.length) - 1));
    else return;
    e.preventDefault();
  };

  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(plotW / 90))));
  const act = active !== null ? points[active] : null;

  return (
    <div ref={wrapRef} className="relative w-full">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={title}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((a) => a ?? points.length - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={onKey}
        className="block outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
      >
        {TICKS.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="rgba(14,24,111,0.10)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#5b6480" style={{ fontVariantNumeric: "tabular-nums" }}>
              {t}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % labelEvery === 0 || i === points.length - 1 ? (
            <text key={i} x={x(i)} y={HEIGHT - 8} textAnchor="middle" fontSize={11} fill="#5b6480">
              {p.label}
            </text>
          ) : null,
        )}
        {act && active !== null && <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} stroke="rgba(14,24,111,0.30)" strokeWidth={1} />}
        <path d={path} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.value)} r={active === i ? 6 : 4} fill={SERIES} stroke={SURFACE} strokeWidth={2} />
        ))}
        {/* Nhãn trực tiếp chọn lọc: chỉ điểm cuối */}
        {points.length > 0 && (
          <text x={Math.min(x(points.length - 1), width - PAD.right)} y={y(points[points.length - 1].value) - 12} textAnchor="end" fontSize={12} fontWeight={600} fill="#111634">
            {Math.round(points[points.length - 1].value)}
          </text>
        )}
      </svg>
      {act && active !== null && (
        <div
          className="pointer-events-none absolute z-10 min-w-36 -translate-x-1/2 rounded-full border border-line bg-surface/95 px-3 py-2 text-xs shadow-xl"
          style={{ left: Math.min(Math.max(x(active), 80), width - 80), top: Math.max(0, y(act.value) - 70) }}
        >
          <p className="text-ink-muted">{act.label}</p>
          <p className="mt-0.5 flex items-center gap-1.5 font-semibold text-ink">
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: SERIES }} />
            {Math.round(act.value)} điểm
          </p>
          <p className="mt-0.5 max-w-48 truncate text-ink">{act.detail}</p>
        </div>
      )}
    </div>
  );
}

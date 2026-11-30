import type { Finger, Hand } from "@/lib/song/types";

/**
 * Hình bàn tay nhìn từ trên xuống (như khi đặt lên phím) với số ngón 1..5. Tay phải: ngón cái nằm bên TRÁI; tay trái
 * là hình đối xứng. Màu theo quy ước của app: tay phải `--hand-right`, tay trái `--hand-left`; ngón được nhấn mạnh tô
 * mint. Vẽ bằng SVG thuần để không phụ thuộc ảnh chụp (bài "Số ngón tay", "Tay trái" của Học cơ bản, khách 2026-11-22
 * yêu cầu có hình thay vì chỉ chữ).
 */
const FINGER_NAMES: Record<Finger, string> = { 1: "cái", 2: "trỏ", 3: "giữa", 4: "áp út", 5: "út" };

/** Vị trí các ngón cho tay PHẢI (x tâm, y đỉnh, chiều cao), toạ độ trong khung 200 x 220. Tay trái lật ngang. */
const FINGERS: { finger: Finger; x: number; top: number; height: number; width: number; rotate?: number }[] = [
  { finger: 1, x: 36, top: 112, height: 62, width: 30, rotate: -35 },
  { finger: 2, x: 78, top: 30, height: 96, width: 28 },
  { finger: 3, x: 110, top: 18, height: 108, width: 28 },
  { finger: 4, x: 142, top: 30, height: 96, width: 27 },
  { finger: 5, x: 172, top: 56, height: 72, width: 24 },
];

export function HandFigure({ hand, highlight = [], className = "" }: { hand: Hand; highlight?: Finger[]; className?: string }) {
  const color = hand === "right" ? "var(--hand-right)" : "var(--hand-left)";
  const hl = new Set(highlight);
  return (
    <svg
      viewBox="0 0 200 220"
      className={className}
      role="img"
      aria-label={`Bàn tay ${hand === "right" ? "phải" : "trái"}: ${FINGERS.map((f) => `ngón ${f.finger} là ngón ${FINGER_NAMES[f.finger]}`).join(", ")}`}
    >
      <g transform={hand === "left" ? "translate(200 0) scale(-1 1)" : undefined}>
        {/* Lòng bàn tay */}
        <rect x="62" y="110" width="118" height="96" rx="34" fill={color} opacity="0.18" stroke={color} strokeWidth="2" />
        {FINGERS.map((f) => {
          const lit = hl.has(f.finger);
          return (
            <g key={f.finger} transform={f.rotate ? `rotate(${f.rotate} ${f.x} ${f.top + f.height})` : undefined}>
              <rect
                x={f.x - f.width / 2}
                y={f.top}
                width={f.width}
                height={f.height}
                rx={f.width / 2}
                fill={lit ? "var(--mint)" : color}
                opacity={lit ? 0.9 : 0.75}
                stroke={color}
                strokeWidth="2"
              />
            </g>
          );
        })}
        {FINGERS.map((f) => {
          // Số đặt ở đầu ngón (đã tính góc xoay của ngón cái)
          const rad = ((f.rotate ?? 0) * Math.PI) / 180;
          const px = f.x + Math.sin(rad) * f.height;
          const py = f.top + f.height - Math.cos(rad) * f.height;
          return (
            <g key={`n${f.finger}`} transform={hand === "left" ? `translate(${px} ${py - 2}) scale(-1 1)` : `translate(${px} ${py - 2})`}>
              <circle r="11" fill="#ffffff" stroke={color} strokeWidth="2" />
              <text textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="800" fill="#1a1a2e">
                {f.finger}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/**
 * Họa tiết khuông nhạc uốn lượn kèm vài nốt nhạc, chỉ để trang trí (aria-hidden). Là dấu ấn "nghệ thuật" DUY NHẤT của
 * giao diện (khách 19.09.26 muốn web "nghệ thuật hơn"): 5 dòng kẻ song song cong theo một đường sóng, nốt tròn nằm đúng
 * trên dòng kẻ / khe, màu navy rất nhạt và một nốt màu mint của logo.
 */
const WIDTH = 1200;
const GAP = 11;

/** Tung độ đường sóng tại hoành độ x (dòng kẻ thứ i lệch xuống i * GAP). */
const waveY = (x: number, i: number) => 120 + 38 * Math.sin((x / WIDTH) * Math.PI * 2 * 0.9 + 0.6) + i * GAP;

function linePath(i: number): string {
  const pts: string[] = [];
  for (let x = 0; x <= WIDTH; x += 24) pts.push(`${x === 0 ? "M" : "L"}${x},${waveY(x, i).toFixed(1)}`);
  return pts.join(" ");
}

/** Nốt: [hoành độ, vị trí trên khuông tính theo nửa khe (0 = dòng trên cùng), có phải nốt nhấn màu mint]. */
const NOTES: [number, number, boolean][] = [
  [180, 5, false],
  [260, 3, false],
  [340, 4, false],
  [520, 2, true],
  [600, 6, false],
  [860, 1, false],
  [940, 3, false],
];

export function StaffFlourish({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${WIDTH} 240`} preserveAspectRatio="none" aria-hidden className={className}>
      <g fill="none" stroke="var(--brand)" strokeOpacity={0.12} strokeWidth={1}>
        {[0, 1, 2, 3, 4].map((i) => (
          <path key={i} d={linePath(i)} />
        ))}
      </g>
      {NOTES.map(([x, halfSteps, accent]) => {
        const y = waveY(x, 0) + (halfSteps * GAP) / 2;
        const color = accent ? "var(--mint)" : "var(--brand)";
        return (
          <g key={x} opacity={accent ? 0.9 : 0.18}>
            <ellipse cx={x} cy={y} rx={7} ry={5} transform={`rotate(-20 ${x} ${y})`} fill={color} />
            <line x1={x + 6.3} y1={y - 1} x2={x + 6.3} y2={y - 34} stroke={color} strokeWidth={1.4} />
          </g>
        );
      })}
    </svg>
  );
}

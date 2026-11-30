import type { LessonKey } from "@/lib/lessons/basics";
import { buildKeyboardLayout, formatNoteLabel } from "@/lib/music/notes";

/**
 * Bàn phím nhỏ bằng SVG cho hình minh họa bước lý thuyết: chỉ vẽ dải phím cần nói tới, tô phím được nhắc theo màu tay
 * kèm số ngón và tên nốt. Độc lập với `pianoStore` (bàn phím chính ở phần thực hành đọc store), nên hình lý thuyết và
 * phím cần bấm ở bài tập không còn lẫn vào nhau (khách 2026-11-22: "nhiều phím xanh hiện lên em chưa hiểu là mục đích gì").
 */
export function MiniKeyboard({ keys, low, high, className = "" }: { keys: LessonKey[]; low: number; high: number; className?: string }) {
  const layout = buildKeyboardLayout(low, high);
  const W = 100; // phần trăm
  const unit = W / layout.whiteKeyCount;
  const H = 36;
  const marked = new Map(keys.map((k) => [k.midi, k]));
  const whites = layout.keys.filter((k) => !k.black);
  const blacks = layout.keys.filter((k) => k.black);
  const colorOf = (hand: LessonKey["hand"]) => (hand === "left" ? "var(--hand-left)" : "var(--hand-right)");
  return (
    <svg viewBox={`0 0 ${W} ${H + 8}`} className={className} role="img" aria-label={`Bàn phím minh họa, phím được đánh dấu: ${keys.map((k) => formatNoteLabel(k.midi, "both")).join(", ")}`}>
      {whites.map((k) => {
        const m = marked.get(k.midi);
        return (
          <g key={k.midi}>
            <rect x={k.x * unit} y={0} width={k.width * unit} height={H} fill={m ? colorOf(m.hand) : "#ffffff"} fillOpacity={m ? 0.35 : 1} stroke="#4a4a5a" strokeWidth="0.3" />
            {k.midi % 12 === 0 && !m && (
              <text x={(k.x + k.width / 2) * unit} y={H - 2.5} textAnchor="middle" fontSize="2.6" fill="#6b6b7b">
                {formatNoteLabel(k.midi, "letter")}
              </text>
            )}
          </g>
        );
      })}
      {blacks.map((k) => {
        const m = marked.get(k.midi);
        return <rect key={k.midi} x={k.x * unit} y={0} width={k.width * unit} height={H * 0.62} rx={0.4} fill={m ? colorOf(m.hand) : "#1b1b2a"} stroke="#000" strokeWidth="0.2" />;
      })}
      {keys.map((k) => {
        const rect = layout.keys.find((r) => r.midi === k.midi);
        if (!rect) return null;
        const cx = (rect.x + rect.width / 2) * unit;
        const cy = rect.black ? H * 0.62 - 4.2 : H - 7.5;
        return (
          <g key={`m${k.midi}-${k.hand}-${k.finger}`}>
            <circle cx={cx} cy={cy} r="2.9" fill={colorOf(k.hand)} />
            <text x={cx} y={cy + 1.05} textAnchor="middle" fontSize="3.4" fontWeight="800" fill="#ffffff">
              {k.finger}
            </text>
            {!rect.black && (
              <text x={cx} y={H + 6} textAnchor="middle" fontSize="3" fontWeight="700" fill="#2b2b3b">
                {formatNoteLabel(k.midi, "vi")}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

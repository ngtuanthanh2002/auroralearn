/**
 * Ảnh xem trước của một bài trong thư viện (khách yêu cầu 2026-10-22 "có thêm hình của bài hát đó"): piano-roll thu nhỏ
 * của vài ô nhịp đầu, vẽ từ `preview` máy chủ trả trong GET /songs (services/songs.build_preview). Mỗi bài một hình khác
 * nhau và là nốt THẬT của bài, không phải ảnh minh họa chung. Màu tay theo bảng chung: phải `#2f4bd8`, trái `#d97706`.
 */
export interface SongPreview {
  span: number;
  /** [start, midi, duration, hand] với hand 0 = trái, 1 = phải. */
  notes: [number, number, number, number][];
}

const W = 160;
const H = 100;
const PAD = 6;

export function SongThumb({ preview, className }: { preview: SongPreview | null | undefined; className?: string }) {
  const notes = preview?.notes ?? [];
  const span = Math.max(preview?.span ?? 1, 0.001);
  const midis = notes.map((n) => n[1]);
  const lo = midis.length ? Math.min(...midis) - 1 : 48;
  const hi = midis.length ? Math.max(...midis) + 1 : 84;
  const rows = Math.max(hi - lo, 12);
  const rowH = (H - PAD * 2) / rows;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={className}
      role="img"
      aria-label={notes.length ? `Xem trước ${notes.length} nốt đầu bài` : "Bài chưa có nốt"}
      preserveAspectRatio="none"
    >
      <rect width={W} height={H} rx="10" fill="#0b1236" />
      {/* Vạch ô nhịp mờ: 4 vạch chia đều khoảng xem trước */}
      {[1, 2, 3].map((i) => (
        <line key={i} x1={PAD + ((W - PAD * 2) * i) / 4} x2={PAD + ((W - PAD * 2) * i) / 4} y1={PAD} y2={H - PAD} stroke="#ffffff" strokeOpacity="0.08" />
      ))}
      {notes.map(([start, midi, dur, hand], i) => {
        const x = PAD + (start / span) * (W - PAD * 2);
        const w = Math.max((dur / span) * (W - PAD * 2), 2);
        const y = PAD + (hi - midi) * rowH;
        return <rect key={i} x={x} y={y} width={w} height={Math.max(rowH - 0.6, 1.2)} rx="1" fill={hand === 0 ? "#d97706" : "#2f4bd8"} opacity="0.95" />;
      })}
      {notes.length === 0 && (
        <text x={W / 2} y={H / 2 + 4} textAnchor="middle" fontSize="11" fill="#9fa9d8">
          Chưa có nốt
        </text>
      )}
    </svg>
  );
}

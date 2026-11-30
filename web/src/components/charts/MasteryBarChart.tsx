"use client";

export interface MasteryRow {
  key: string;
  label: string;
  /** 0..1 */
  value: number;
  attempts: number;
  correct: number;
}

const SERIES = "#2f4bd8"; // slot 1 (light), đã validate bằng validate_palette.js trên nền sáng (2026-09-16)

/**
 * Thanh ngang một series (mức thành thạo 0-100%).
 *
 * Dựng bằng HTML thay cho SVG từ 2026-09-19: bản SVG đặt cột nhãn rộng cố định 88 đơn vị với `overflow-visible`, nhãn
 * dài ("Lặp lại cùng nốt (0 nửa cung)") tràn sang thẻ bên cạnh trên máy tính và ra ngoài màn hình trên điện thoại
 * (khách báo). Nay nhãn chiếm tối đa 45% bề ngang và tự xuống dòng; số lần đúng / tổng hiện luôn, không cần rê chuột.
 * Nhãn chữ dùng màu chữ, không dùng màu series.
 */
export function MasteryBarChart({ rows, title }: { rows: readonly MasteryRow[]; title: string }) {
  return (
    <div role="table" aria-label={title} className="flex flex-col gap-1.5">
      {rows.map((r) => {
        const pct = Math.round(Math.max(0, Math.min(1, r.value)) * 100);
        return (
          <div
            key={r.key}
            role="row"
            title={`${r.label}: thành thạo ${pct}% · đúng ${r.correct}/${r.attempts} lần`}
            className="grid grid-cols-[minmax(0,45%)_minmax(0,1fr)] items-center gap-2 text-xs"
          >
            <span role="rowheader" className="text-right leading-tight text-ink-muted [overflow-wrap:anywhere]">
              {r.label}
            </span>
            {/* Con số đứng NGAY SAU đầu thanh (thanh chiếm tối đa 60% ô, phần còn lại dành cho số) */}
            <span role="cell" className="flex min-w-0 items-center gap-1.5 border-l border-line pl-1">
              <span
                className="block h-3.5 shrink-0 rounded-r"
                style={{ width: `${pct * 0.6}%`, minWidth: 2, background: SERIES, opacity: r.attempts === 0 ? 0.35 : 1 }}
              />
              <span className="whitespace-nowrap text-ink tabular-nums">
                {pct}% <span className="text-ink-muted">· {r.correct}/{r.attempts}</span>
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

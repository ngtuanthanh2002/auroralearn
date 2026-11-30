"use client";

import { useEffect, useState } from "react";
import type { ChordEvent } from "@/lib/song/types";

function chordAt(chords: readonly ChordEvent[], t: number): { now: string | null; next: string | null } {
  let i = -1;
  // Bài có vài trăm hợp âm là nhiều; tìm nhị phân để khỏi quét cả mảng mỗi khung hình.
  let lo = 0;
  let hi = chords.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (chords[mid].start <= t + 1e-6) {
      i = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const cur = i >= 0 && t < chords[i].end && chords[i].label !== "N" ? chords[i].label : null;
  let next: string | null = null;
  for (let k = i + 1; k < chords.length; k++) {
    if (chords[k].label !== "N" && chords[k].label !== cur) {
      next = chords[k].label;
      break;
    }
  }
  return { now: cur, next };
}

/**
 * Tên hợp âm đang chơi và hợp âm sắp tới, cho bước "Tay trái: hợp âm" của lộ trình. Cập nhật theo đồng hồ bài bằng
 * requestAnimationFrame nhưng chỉ render lại khi tên đổi (trang Học bài không được render lại mỗi khung hình).
 */
export function CurrentChordBadge({ chords, getSongTime }: { chords: readonly ChordEvent[]; getSongTime: () => number }) {
  const [label, setLabel] = useState<{ now: string | null; next: string | null }>({ now: null, next: null });
  useEffect(() => {
    let raf = 0;
    let last = "";
    const tick = () => {
      const v = chordAt(chords, getSongTime());
      const sig = `${v.now}|${v.next}`;
      if (sig !== last) {
        last = sig;
        setLabel(v);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [chords, getSongTime]);
  if (!label.now && !label.next) return null;
  return (
    <div
      data-testid="current-chord"
      className="pointer-events-none absolute right-3 top-3 rounded-lg border border-line bg-white/92 px-3 py-1.5 text-ink shadow md:right-5"
    >
      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Hợp âm</span>
      <span className="ml-2 text-lg font-extrabold">{label.now ?? "-"}</span>
      {label.next && <span className="ml-2 text-xs text-ink-muted">tiếp: {label.next}</span>}
    </div>
  );
}

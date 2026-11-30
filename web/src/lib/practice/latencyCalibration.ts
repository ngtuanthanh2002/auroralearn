/**
 * Đo độ trễ input của thiết bị: người dùng nhấn theo tiếng metronome, độ trễ = trung vị (tap − click gần nhất).
 * Dùng trung vị + MAD (median absolute deviation) để bền với vài lần nhấn lệch.
 */
export interface LatencyEstimate {
  /** Giây. Dương = nhấn muộn hơn tiếng click (trễ hệ thống + phản xạ). */
  offset: number;
  /** Độ phân tán (giây) - lớn nghĩa là nhấn không đều, nên đo lại. */
  mad: number;
  used: number;
  discarded: number;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * @param tapTimes thời điểm nhấn (giây, cùng đồng hồ với clickTimes)
 * @param clickTimes thời điểm phát click (giây)
 * @param beatDur khoảng cách giữa hai click - lần nhấn lệch quá nửa phách bị loại
 * @param minTaps số lần nhấn hợp lệ tối thiểu
 */
export function estimateLatency(tapTimes: readonly number[], clickTimes: readonly number[], beatDur: number, minTaps = 6): LatencyEstimate | null {
  if (clickTimes.length === 0) return null;
  const sorted = [...clickTimes].sort((a, b) => a - b);
  const offsets: number[] = [];
  let discarded = 0;
  for (const tap of tapTimes) {
    let lo = 0;
    let hi = sorted.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < tap) lo = mid + 1;
      else hi = mid;
    }
    const candidates = [sorted[lo], sorted[lo - 1]].filter((v) => v !== undefined);
    const nearest = candidates.reduce((best, c) => (Math.abs(tap - c) < Math.abs(tap - best) ? c : best));
    const d = tap - nearest;
    if (Math.abs(d) > beatDur / 2) discarded++;
    else offsets.push(d);
  }
  if (offsets.length < minTaps) return null;
  const offset = median(offsets);
  const mad = median(offsets.map((o) => Math.abs(o - offset)));
  return { offset, mad, used: offsets.length, discarded };
}

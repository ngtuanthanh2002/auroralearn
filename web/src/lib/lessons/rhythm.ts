/**
 * Bài tập gõ theo nhịp của bài "Nhịp và trường độ" (bài mới 2026-11-23, user chốt thêm bài). Máy gõ nhịp đếm vào một ô,
 * rồi người học bấm bất kỳ phím nào đúng lúc tiếng gõ trong `beats` phách. Mỗi phách tính ĐÚNG khi có một lần bấm cách
 * tiếng gõ không quá `toleranceSec` (mỗi lần bấm chỉ khớp một phách). Đạt khi đúng ít nhất `PASS_RATIO` số phách.
 * Dung sai 0,15 giây là giá trị khởi điểm cho người mới (chấm điểm bài hát dùng cửa sổ chặt hơn).
 */
export interface RhythmDef {
  bpm: number;
  /** Số phách đếm vào (không chấm). */
  countIn: number;
  /** Số phách phải gõ. */
  beats: number;
  toleranceSec: number;
}

export const DEFAULT_RHYTHM: RhythmDef = { bpm: 80, countIn: 4, beats: 8, toleranceSec: 0.15 };
export const PASS_RATIO = 0.75;

/** Thời điểm (giây, cùng đồng hồ với `start`) của các phách đếm vào rồi các phách phải gõ. */
export function beatSchedule(start: number, def: RhythmDef): { countIn: number[]; targets: number[] } {
  const period = 60 / def.bpm;
  const countIn = Array.from({ length: def.countIn }, (_, i) => start + i * period);
  const targets = Array.from({ length: def.beats }, (_, i) => start + (def.countIn + i) * period);
  return { countIn, targets };
}

/**
 * Khớp từng phách với lần bấm gần nhất chưa dùng trong dung sai. Trả về độ lệch (bấm trừ phách, giây) từng phách,
 * null nếu phách đó không có lần bấm nào trong dung sai.
 */
export function matchTaps(taps: readonly number[], targets: readonly number[], toleranceSec: number): (number | null)[] {
  const used = new Set<number>();
  return targets.map((t) => {
    let best = -1;
    let bestDiff = Infinity;
    taps.forEach((tap, i) => {
      if (used.has(i)) return;
      const diff = Math.abs(tap - t);
      if (diff <= toleranceSec && diff < bestDiff) {
        best = i;
        bestDiff = diff;
      }
    });
    if (best < 0) return null;
    used.add(best);
    return taps[best] - t;
  });
}

export function rhythmPassed(offsets: readonly (number | null)[]): boolean {
  const hits = offsets.filter((o) => o !== null).length;
  return hits >= Math.ceil(offsets.length * PASS_RATIO);
}

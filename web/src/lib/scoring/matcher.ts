/**
 * Chấm nốt đúng/sai + nhịp.
 *
 * - `scorePerformance`: chấm chính xác sau khi chơi (offline). Ghép nốt bằng quy hoạch động tối ưu
 *   (tối đa số cặp khớp, rồi tối thiểu tổng độ lệch thời gian) theo từng cao độ.
 *   Với cùng một cao độ, luôn tồn tại lời giải tối ưu không "bắt chéo" (sự kiện 1 chiều thời gian),
 *   nên DP căn chỉnh theo thứ tự cho kết quả tối ưu toàn cục - khác với ghép tham lam.
 * - `LiveScorer`: phản hồi tức thì khi đang chơi (ghép nốt gần nhất) - dùng cho hiệu ứng UI.
 */

export interface ExpectedNote {
  id: string;
  midi: number;
  start: number;
  duration: number;
}

export interface PlayedNote {
  midi: number;
  /** Thời điểm nhấn trên trục thời gian của bài (giây), đã bù độ trễ thiết bị. */
  time: number;
  velocity: number;
}

/** Cửa sổ dung sai: offset = played.time − expected.start phải nằm trong [−early, +late]. */
export interface ScoringWindow {
  early: number;
  late: number;
}

/**
 * Giá trị KHỞI ĐIỂM, chưa được kiểm chứng bằng thử nghiệm người dùng - phải tinh chỉnh.
 */
export const DEFAULT_WINDOWS = {
  easy: { early: 0.25, late: 0.3 },
  normal: { early: 0.15, late: 0.2 },
  hard: { early: 0.09, late: 0.12 },
} as const satisfies Record<string, ScoringWindow>;

export interface HitResult {
  expectedId: string;
  playedIndex: number;
  offset: number;
}

export interface WrongPitchResult {
  expectedId: string;
  playedIndex: number;
  expectedMidi: number;
  playedMidi: number;
  offset: number;
}

export interface TimingStats {
  count: number;
  meanOffset: number;
  meanAbsOffset: number;
  stdOffset: number;
  /** Độ dốc hồi quy offset theo thời gian (giây lệch / giây bài). > 0: chậm dần, < 0: nhanh dần. */
  driftSlope: number;
  /** Tỉ lệ nốt đúng có |offset| ≤ onTimeThreshold. */
  onTimeRatio: number;
}

export interface PerformanceResult {
  hits: HitResult[];
  wrong: WrongPitchResult[];
  missedIds: string[];
  extraIndices: number[];
  /** hits / số nốt kỳ vọng */
  noteAccuracy: number;
  /** hits / số nốt đã chơi */
  precision: number;
  f1: number;
  timing: TimingStats;
  /** 0..100 */
  overall: number;
}

export interface ScoreOptions {
  window: ScoringWindow;
  /** Ngưỡng "đúng nhịp" (giây). Mặc định 0.05 - giá trị khởi điểm, cần tinh chỉnh. */
  onTimeThreshold?: number;
  /** Trọng số điểm tổng. Mặc định notes 0.7, timing 0.3. */
  weights?: { notes: number; timing: number };
}

const SKIP_COST = 1e3;
/** Dung sai dấu phẩy động cho biên cửa sổ (ví dụ 1.3 − 1.0 = 0.30000000000000004). */
const EPS = 1e-9;

/**
 * Căn chỉnh tối ưu hai dãy thời gian đã sắp xếp tăng dần.
 * Trả về các cặp chỉ số [i (expected), j (played)].
 */
export function alignSequences(expectedTimes: number[], playedTimes: number[], window: ScoringWindow): Array<[number, number]> {
  const maxGap = window.early + window.late;
  const result: Array<[number, number]> = [];

  // Chia đoạn độc lập: nếu khoảng trống giữa hai sự kiện liên tiếp (gộp cả hai dãy) > early+late thì không cặp nào vắt qua được.
  let ei = 0;
  let pj = 0;
  while (ei < expectedTimes.length || pj < playedTimes.length) {
    const segE0 = ei;
    const segP0 = pj;
    let last = -Infinity;
    while (ei < expectedTimes.length || pj < playedTimes.length) {
      const nextE = ei < expectedTimes.length ? expectedTimes[ei] : Infinity;
      const nextP = pj < playedTimes.length ? playedTimes[pj] : Infinity;
      const next = Math.min(nextE, nextP);
      if (last !== -Infinity && next - last > maxGap) break;
      last = next;
      if (nextE <= nextP) ei++;
      else pj++;
    }
    alignSegment(expectedTimes, segE0, ei, playedTimes, segP0, pj, window, result);
  }
  return result;
}

function alignSegment(
  e: number[],
  e0: number,
  e1: number,
  p: number[],
  p0: number,
  p1: number,
  window: ScoringWindow,
  out: Array<[number, number]>,
): void {
  const n = e1 - e0;
  const m = p1 - p0;
  if (n === 0 || m === 0) return;
  const cols = m + 1;
  const dp = new Float64Array((n + 1) * cols);
  // 0 = skip expected, 1 = skip played, 2 = match
  const move = new Uint8Array((n + 1) * cols);
  for (let i = 1; i <= n; i++) {
    dp[i * cols] = i * SKIP_COST;
    move[i * cols] = 0;
  }
  for (let j = 1; j <= m; j++) {
    dp[j] = j * SKIP_COST;
    move[j] = 1;
  }
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      let best = dp[(i - 1) * cols + j] + SKIP_COST;
      let mv = 0;
      const skipP = dp[i * cols + j - 1] + SKIP_COST;
      if (skipP < best) {
        best = skipP;
        mv = 1;
      }
      const offset = p[p0 + j - 1] - e[e0 + i - 1];
      if (offset >= -window.early - EPS && offset <= window.late + EPS) {
        const matchCost = dp[(i - 1) * cols + j - 1] + Math.abs(offset);
        if (matchCost < best) {
          best = matchCost;
          mv = 2;
        }
      }
      dp[i * cols + j] = best;
      move[i * cols + j] = mv;
    }
  }
  let i = n;
  let j = m;
  const pairs: Array<[number, number]> = [];
  while (i > 0 || j > 0) {
    const mv = move[i * cols + j];
    if (i > 0 && j > 0 && mv === 2) {
      pairs.push([e0 + i - 1, p0 + j - 1]);
      i--;
      j--;
    } else if (i > 0 && (mv === 0 || j === 0)) {
      i--;
    } else {
      j--;
    }
  }
  for (let k = pairs.length - 1; k >= 0; k--) out.push(pairs[k]);
}

export function computeTimingStats(offsets: number[], times: number[], onTimeThreshold: number): TimingStats {
  const count = offsets.length;
  if (count === 0) {
    return { count: 0, meanOffset: 0, meanAbsOffset: 0, stdOffset: 0, driftSlope: 0, onTimeRatio: 0 };
  }
  let sum = 0;
  let sumAbs = 0;
  let onTime = 0;
  for (const o of offsets) {
    sum += o;
    sumAbs += Math.abs(o);
    if (Math.abs(o) <= onTimeThreshold) onTime++;
  }
  const mean = sum / count;
  let variance = 0;
  for (const o of offsets) variance += (o - mean) ** 2;
  variance /= count;

  let slope = 0;
  if (count >= 2) {
    const meanT = times.reduce((a, b) => a + b, 0) / count;
    let num = 0;
    let den = 0;
    for (let k = 0; k < count; k++) {
      num += (times[k] - meanT) * (offsets[k] - mean);
      den += (times[k] - meanT) ** 2;
    }
    slope = den > 0 ? num / den : 0;
  }
  return {
    count,
    meanOffset: mean,
    meanAbsOffset: sumAbs / count,
    stdOffset: Math.sqrt(variance),
    driftSlope: slope,
    onTimeRatio: onTime / count,
  };
}

export function scorePerformance(expected: ExpectedNote[], played: PlayedNote[], options: ScoreOptions): PerformanceResult {
  const { window } = options;
  const onTimeThreshold = options.onTimeThreshold ?? 0.05;
  const weights = options.weights ?? { notes: 0.7, timing: 0.3 };

  const expIdx = expected.map((_, i) => i).sort((a, b) => expected[a].start - expected[b].start);
  const playIdx = played.map((_, i) => i).sort((a, b) => played[a].time - played[b].time);

  // Bước 1: ghép cùng cao độ.
  const byPitchE = new Map<number, number[]>();
  const byPitchP = new Map<number, number[]>();
  for (const i of expIdx) push(byPitchE, expected[i].midi, i);
  for (const j of playIdx) push(byPitchP, played[j].midi, j);

  const matchedE = new Uint8Array(expected.length);
  const matchedP = new Uint8Array(played.length);
  const hits: HitResult[] = [];

  for (const [midi, eList] of byPitchE) {
    const pList = byPitchP.get(midi);
    if (!pList) continue;
    const pairs = alignSequences(
      eList.map((i) => expected[i].start),
      pList.map((j) => played[j].time),
      window,
    );
    for (const [a, b] of pairs) {
      const i = eList[a];
      const j = pList[b];
      matchedE[i] = 1;
      matchedP[j] = 1;
      hits.push({ expectedId: expected[i].id, playedIndex: j, offset: played[j].time - expected[i].start });
    }
  }

  // Bước 2: phần còn lại - nốt chơi sai cao độ nhưng đúng thời điểm.
  const leftE = expIdx.filter((i) => !matchedE[i]);
  const leftP = playIdx.filter((j) => !matchedP[j]);
  const wrong: WrongPitchResult[] = [];
  const wrongPairs = alignSequences(
    leftE.map((i) => expected[i].start),
    leftP.map((j) => played[j].time),
    window,
  );
  for (const [a, b] of wrongPairs) {
    const i = leftE[a];
    const j = leftP[b];
    matchedE[i] = 1;
    matchedP[j] = 1;
    wrong.push({
      expectedId: expected[i].id,
      playedIndex: j,
      expectedMidi: expected[i].midi,
      playedMidi: played[j].midi,
      offset: played[j].time - expected[i].start,
    });
  }

  const missedIds = expIdx.filter((i) => !matchedE[i]).map((i) => expected[i].id);
  const extraIndices = playIdx.filter((j) => !matchedP[j]);

  hits.sort((a, b) => played[a.playedIndex].time - played[b.playedIndex].time);
  const timing = computeTimingStats(
    hits.map((h) => h.offset),
    hits.map((h) => played[h.playedIndex].time),
    onTimeThreshold,
  );

  const noteAccuracy = expected.length ? hits.length / expected.length : 0;
  const precision = played.length ? hits.length / played.length : 0;
  const f1 = noteAccuracy + precision > 0 ? (2 * noteAccuracy * precision) / (noteAccuracy + precision) : 0;
  const overall = Math.round(100 * (weights.notes * f1 + weights.timing * timing.onTimeRatio * noteAccuracy));

  return { hits, wrong, missedIds, extraIndices, noteAccuracy, precision, f1, timing, overall };
}

function push(map: Map<number, number[]>, key: number, value: number) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export type LiveEvent =
  | { kind: "hit"; expected: ExpectedNote; offset: number }
  | { kind: "wrong"; nearest: ExpectedNote; offset: number }
  | { kind: "extra" };

/**
 * Chấm tức thì cho UI (phản hồi ngay khi nhấn). Ghép nốt gần nhất chưa khớp - không tối ưu toàn cục;
 * báo cáo cuối bài dùng `scorePerformance`.
 */
export class LiveScorer {
  private readonly notes: ExpectedNote[];
  private readonly matched: Uint8Array;
  private missCursor = 0;

  constructor(expected: ExpectedNote[], private readonly window: ScoringWindow) {
    this.notes = [...expected].sort((a, b) => a.start - b.start);
    this.matched = new Uint8Array(this.notes.length);
  }

  /** Reset trạng thái để chơi lại từ `fromTime` (các nốt trước đó bị bỏ qua). */
  reset(fromTime = 0): void {
    this.matched.fill(0);
    this.missCursor = lowerBound(this.notes, fromTime - this.window.early);
  }

  noteOn(midi: number, time: number): LiveEvent {
    const lo = lowerBound(this.notes, time - this.window.late - EPS);
    let best = -1;
    let bestAbs = Infinity;
    let nearestAny = -1;
    let nearestAnyAbs = Infinity;
    for (let i = lo; i < this.notes.length && this.notes[i].start <= time + this.window.early + EPS; i++) {
      if (this.matched[i]) continue;
      const abs = Math.abs(time - this.notes[i].start);
      if (this.notes[i].midi === midi && abs < bestAbs) {
        best = i;
        bestAbs = abs;
      }
      if (abs < nearestAnyAbs) {
        nearestAny = i;
        nearestAnyAbs = abs;
      }
    }
    if (best >= 0) {
      this.matched[best] = 1;
      return { kind: "hit", expected: this.notes[best], offset: time - this.notes[best].start };
    }
    if (nearestAny >= 0) {
      return { kind: "wrong", nearest: this.notes[nearestAny], offset: time - this.notes[nearestAny].start };
    }
    return { kind: "extra" };
  }

  /** Gọi mỗi frame; trả về các nốt vừa bị bỏ lỡ (quá hạn cửa sổ). */
  advance(time: number): ExpectedNote[] {
    const missed: ExpectedNote[] = [];
    while (this.missCursor < this.notes.length && this.notes[this.missCursor].start + this.window.late + EPS < time) {
      if (!this.matched[this.missCursor]) missed.push(this.notes[this.missCursor]);
      this.missCursor++;
    }
    return missed;
  }
}

function lowerBound(notes: ExpectedNote[], t: number): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].start < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

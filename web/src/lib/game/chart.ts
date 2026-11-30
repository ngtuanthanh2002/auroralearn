/**
 * Mini game mũi tên: kiểu dữ liệu chart và cách chấm điểm.
 *
 * Phần chấm điểm (`scoreTaps`) là BẢN SAO Y HỆT của `server/app/services/game.py::score_taps`: trình duyệt dùng để
 * hiện điểm tức thì trong lúc chơi, máy chủ chấm lại từ danh sách lần bấm rồi mới ghi bảng xếp hạng (khách có trao
 * thưởng nên không tin điểm do trình duyệt gửi). Đổi ngưỡng hay công thức thì phải đổi CẢ HAI nơi; test ở hai phía
 * dùng chung một ví dụ số để bắt lệch (`chart.test.ts`, `tests/test_game.py`).
 */

export interface ChartNote {
  /** Thời điểm trên trục thời gian của bài (giây). */
  t: number;
  /** 0 trái, 1 xuống, 2 lên, 3 phải. */
  lane: number;
}

export interface GameArrow extends ChartNote {
  /** Thời gian mũi tên đi từ mép trên xuống vòng bấm (giây): ngắn dần khi bài tăng tốc. */
  approachSec: number;
}

export interface SoundNote {
  midi: number;
  t: number;
  duration: number;
  velocity: number;
}

export interface GameChart {
  songId: string;
  title: string;
  notes: GameArrow[];
  /** Mọi nốt máy tự chơi (giai điệu + đệm), đã sắp theo thời gian. */
  sound: SoundNote[];
  count: number;
  durationSec: number;
  /** Hết đoạn dễ (giây); sau mốc này bài tăng tốc. */
  easySec: number;
  maxScore: number;
  windows: { perfectSec: number; goodSec: number };
}

export interface Tap {
  t: number;
  lane: number;
}

export type Judgement = "perfect" | "good" | "miss" | "extra";

export interface ScoreState {
  score: number;
  combo: number;
  maxCombo: number;
  perfect: number;
  good: number;
  miss: number;
  extra: number;
}

export const LANES = 4;
export const PERFECT_SEC = 0.06;
export const GOOD_SEC = 0.14;
export const PERFECT_POINTS = 100;
export const GOOD_POINTS = 60;
export const EXTRA_TAP_PENALTY = 20;
export const COMBO_CAP = 50;
export const COMBO_STEP = 0.02;

export function comboMultiplier(combo: number): number {
  return 1 + Math.min(combo, COMBO_CAP) * COMBO_STEP;
}

export function maxScore(count: number): number {
  let total = 0;
  for (let i = 0; i < count; i++) total += PERFECT_POINTS * comboMultiplier(i);
  return Math.round(total);
}

export function accuracyOf(s: Pick<ScoreState, "perfect" | "good">, total: number): number {
  return total > 0 ? (s.perfect + 0.6 * s.good) / total : 0;
}

/**
 * Bộ chấm chạy dần theo thời gian thật: `tap()` khi người chơi bấm, `advance(now)` mỗi khung hình để đánh dấu mũi tên
 * đã trôi qua cửa sổ GOOD là trượt. Kết quả cuối (sau `advance(hết bài)`) trùng với `scoreTaps` trên cùng danh sách bấm,
 * vì cả hai đều ghép mỗi lần bấm với mũi tên CHƯA TRÚNG cùng làn gần nhất trong cửa sổ.
 */
export class LiveScorer {
  readonly hit: boolean[];
  readonly judged: boolean[];
  private total = 0;
  private readonly byLane: number[][] = Array.from({ length: LANES }, () => []);
  /** Mũi tên đầu tiên của mỗi làn chưa bị đánh dấu trượt (để advance không quét lại từ đầu). */
  private readonly cursor: number[] = Array.from({ length: LANES }, () => 0);
  state: ScoreState = { score: 0, combo: 0, maxCombo: 0, perfect: 0, good: 0, miss: 0, extra: 0 };

  constructor(readonly notes: readonly ChartNote[]) {
    this.hit = notes.map(() => false);
    this.judged = notes.map(() => false);
    notes.forEach((n, i) => this.byLane[n.lane]?.push(i));
  }

  /** Trả về nhận định của lần bấm và chỉ số mũi tên trúng (nếu có). */
  tap(t: number, lane: number): { judgement: Judgement; index: number } {
    const s = this.state;
    if (lane < 0 || lane >= LANES) return { judgement: "extra", index: -1 };
    let best = -1;
    let bestD = GOOD_SEC + 1e-9;
    for (const i of this.byLane[lane]) {
      if (this.hit[i]) continue;
      const d = Math.abs(this.notes[i].t - t);
      if (d <= GOOD_SEC && d < bestD) {
        best = i;
        bestD = d;
      }
      if (this.notes[i].t - t > GOOD_SEC) break;
    }
    if (best < 0) {
      s.extra++;
      s.combo = 0;
      this.total = Math.max(0, this.total - EXTRA_TAP_PENALTY);
      s.score = Math.round(this.total);
      return { judgement: "extra", index: -1 };
    }
    this.hit[best] = true;
    this.judged[best] = true;
    const perfect = bestD <= PERFECT_SEC;
    if (perfect) s.perfect++;
    else s.good++;
    this.total += (perfect ? PERFECT_POINTS : GOOD_POINTS) * comboMultiplier(s.combo);
    s.combo++;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    s.score = Math.round(this.total);
    return { judgement: perfect ? "perfect" : "good", index: best };
  }

  /** Đánh dấu trượt các mũi tên đã quá cửa sổ GOOD mà chưa trúng. Trả về chỉ số các mũi tên vừa trượt. */
  advance(now: number): number[] {
    const missed: number[] = [];
    for (let lane = 0; lane < LANES; lane++) {
      const idx = this.byLane[lane];
      while (this.cursor[lane] < idx.length) {
        const i = idx[this.cursor[lane]];
        if (this.notes[i].t + GOOD_SEC >= now) break;
        if (!this.hit[i] && !this.judged[i]) {
          this.judged[i] = true;
          this.state.miss++;
          this.state.combo = 0;
          missed.push(i);
        }
        this.cursor[lane]++;
      }
    }
    return missed;
  }

  get accuracy(): number {
    return accuracyOf(this.state, this.notes.length);
  }
}

/** Chấm một lượt từ danh sách lần bấm (dùng trong test đối chiếu với máy chủ). */
export function scoreTaps(notes: readonly ChartNote[], taps: readonly Tap[]): ScoreState & { accuracy: number } {
  const scorer = new LiveScorer(notes);
  for (const tap of [...taps].sort((a, b) => a.t - b.t)) scorer.tap(tap.t, tap.lane);
  scorer.advance(Number.POSITIVE_INFINITY);
  return { ...scorer.state, accuracy: scorer.accuracy };
}

/**
 * Lộ trình học một bài theo tay (khách yêu cầu 2026-11-27): tay phải chơi giai điệu trước, sau đó tay trái học hợp
 * âm, cuối cùng ghép hai tay với nốt rơi của cả hai tay cùng lúc.
 *
 * Một bước ĐẠT khi có một lượt chơi phủ gần hết bài (`FULL_SONG_RATIO`, cùng mốc với bài giao của lớp học ở
 * server/app/services/classes.py) đạt từ `PASS_SCORE` điểm, ở đúng độ khó đang chọn. Luyện lặp một ô nhịp rồi được
 * điểm cao không tính là qua bước. Cả chế độ Chờ nốt lẫn Chấm điểm đều được tính: đây là lộ trình tự học cho người
 * mới, không phải bài kiểm tra (bài giao của lớp học vẫn chỉ nhận chế độ Chấm điểm).
 *
 * Không khóa bước: người học vẫn chọn tay nào cũng được, lộ trình chỉ đánh dấu bước đã đạt và gợi ý bước kế tiếp.
 */

export type PathHand = "right" | "left" | "both";

export const PATH_STEPS: readonly { hand: PathHand; title: string }[] = [
  { hand: "right", title: "Tay phải: giai điệu" },
  { hand: "left", title: "Tay trái: hợp âm" },
  { hand: "both", title: "Ghép hai tay" },
];

/** Điểm tối thiểu để qua một bước (quyết định sản phẩm, chưa thử với người học thật). */
export const PASS_SCORE = 80;
/** Lượt chơi phải phủ ít nhất tỉ lệ này của bài mới được tính. */
export const FULL_SONG_RATIO = 0.9;

/** Điểm cao nhất (0-100) của từng bước; thiếu khóa = chưa có lượt nào phủ cả bài. */
export type PathProgress = Partial<Record<PathHand, number>>;

export interface PathRun {
  hand: string;
  difficulty: string;
  score: number;
  rangeStart: number;
  rangeEnd: number;
}

/**
 * Điểm của một buổi tập lấy từ máy chủ, quy về đúng con số bảng kết quả đã hiện cho người học.
 * Chế độ Chờ nốt lưu `overall` = đúng / số lần bấm, nên bấm đúng 3 nốt rồi Kết thúc vẫn được 100 dù khoảng ghi nhận là
 * cả bài. Bảng kết quả dùng đúng / max(số nốt, số lần bấm) = min(noteAccuracy, precision): phải chơi hết bài mới cao.
 * Chế độ Chấm điểm: dừng sớm thì các nốt chưa chơi bị tính là bỏ lỡ, `overall` dùng được nguyên.
 */
export function sessionPathScore(s: { mode: string; result: { overall: number; noteAccuracy: number; precision: number } }): number {
  if (s.mode === "wait") return 100 * Math.min(s.result.noteAccuracy, s.result.precision);
  return s.result.overall;
}

export function isPathHand(h: string): h is PathHand {
  return h === "right" || h === "left" || h === "both";
}

export function coversSong(rangeStart: number, rangeEnd: number, songEnd: number): boolean {
  if (!(songEnd > 0)) return false;
  return rangeEnd - rangeStart >= FULL_SONG_RATIO * songEnd - 1e-6;
}

/** Thêm một lượt chơi vào tiến độ (trả object mới; lượt không phủ cả bài hoặc khác độ khó thì bỏ qua). */
export function recordRun(progress: PathProgress, run: PathRun, difficulty: string, songEnd: number): PathProgress {
  if (run.difficulty !== difficulty || !isPathHand(run.hand)) return progress;
  if (!coversSong(run.rangeStart, run.rangeEnd, songEnd)) return progress;
  const score = Number.isFinite(run.score) ? Math.max(0, Math.min(100, run.score)) : 0;
  const prev = progress[run.hand];
  if (prev !== undefined && prev >= score) return progress;
  return { ...progress, [run.hand]: score };
}

export function fromRuns(runs: readonly PathRun[], difficulty: string, songEnd: number): PathProgress {
  return runs.reduce<PathProgress>((p, r) => recordRun(p, r, difficulty, songEnd), {});
}

export function mergeProgress(a: PathProgress, b: PathProgress): PathProgress {
  const out: PathProgress = { ...a };
  for (const h of ["right", "left", "both"] as const) {
    const v = b[h];
    if (v !== undefined && (out[h] === undefined || (out[h] as number) < v)) out[h] = v;
  }
  return out;
}

export function isPassed(progress: PathProgress, hand: PathHand): boolean {
  return (progress[hand] ?? -1) >= PASS_SCORE;
}

/** Bước nên tập tiếp: bước đầu tiên chưa đạt; đạt cả ba thì null. */
export function nextStep(progress: PathProgress): PathHand | null {
  for (const s of PATH_STEPS) if (!isPassed(progress, s.hand)) return s.hand;
  return null;
}

/** Bước sau `hand` trong lộ trình (ghép hai tay là bước cuối). */
export function stepAfter(hand: PathHand): PathHand | null {
  const i = PATH_STEPS.findIndex((s) => s.hand === hand);
  return i >= 0 && i + 1 < PATH_STEPS.length ? PATH_STEPS[i + 1].hand : null;
}

export function stepNumber(hand: PathHand): number {
  return PATH_STEPS.findIndex((s) => s.hand === hand) + 1;
}

export function stepTitle(hand: PathHand): string {
  return PATH_STEPS.find((s) => s.hand === hand)?.title ?? "";
}

// ---- Lưu trên máy (khách chưa đăng nhập, và để thấy ngay kết quả vừa chơi khi chưa kịp lưu lên máy chủ) ----

const STORAGE_PREFIX = "pianoai.learn.path.";

function storageKey(songId: string, difficulty: string): string {
  return `${STORAGE_PREFIX}${songId}.${difficulty}`;
}

export function loadLocalProgress(songId: string, difficulty: string): PathProgress {
  try {
    const raw = localStorage.getItem(storageKey(songId, difficulty));
    if (!raw) return {};
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const out: PathProgress = {};
    for (const h of ["right", "left", "both"] as const) {
      const v = obj[h];
      if (typeof v === "number" && Number.isFinite(v)) out[h] = Math.max(0, Math.min(100, v));
    }
    return out;
  } catch {
    return {};
  }
}

export function saveLocalProgress(songId: string, difficulty: string, progress: PathProgress): void {
  try {
    localStorage.setItem(storageKey(songId, difficulty), JSON.stringify(progress));
  } catch {
    /* localStorage có thể bị chặn */
  }
}

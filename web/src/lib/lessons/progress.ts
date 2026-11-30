/**
 * Tiến độ và luật mở khóa của Học cơ bản (khách 2026-11-22: "nên chia cấp độ, kiểu học xong bài 1 cái đi map lên bài 2
 * rồi dần dần"; user chốt 2026-11-23: khóa CỨNG, bài sau chỉ mở khi bài trước đã hoàn thành bài tập).
 *
 * - Chưa đăng nhập: danh sách bài đã xong lưu ở localStorage (`PROGRESS_KEY`).
 * - Đã đăng nhập: lấy từ máy chủ (`GET /lessons/progress`), GỘP với bản trên máy (người học thử trước khi đăng ký
 *   không mất tiến độ), bài chỉ có trên máy thì đẩy lên máy chủ.
 * Logic thuần ở đây để test được; phần gọi mạng ở CoBanClient.
 */

export const PROGRESS_KEY = "pianoai.lessons.progress";

export function loadLocalProgress(): string[] {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function saveLocalProgress(completed: Iterable<string>): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify([...new Set(completed)]));
  } catch {
    /* localStorage bị chặn */
  }
}

/** Hợp hai danh sách, giữ thứ tự: bản máy chủ trước, rồi bài chỉ có trên máy. */
export function mergeProgress(server: Iterable<string>, local: Iterable<string>): string[] {
  const out = [...new Set(server)];
  const seen = new Set(out);
  for (const id of local) {
    if (seen.has(id)) continue;
    out.push(id);
    seen.add(id);
  }
  return out;
}

/** Bài có trên máy mà máy chủ chưa có (cần đẩy lên). */
export function localOnly(server: Iterable<string>, local: Iterable<string>): string[] {
  const s = new Set(server);
  return [...new Set(local)].filter((id) => !s.has(id));
}

/** Bài thứ `index` mở khi là bài đầu, hoặc bài ngay trước nó đã hoàn thành. */
export function isUnlocked(lessonIds: readonly string[], completed: ReadonlySet<string>, index: number): boolean {
  if (index <= 0) return true;
  if (index >= lessonIds.length) return false;
  return completed.has(lessonIds[index - 1]);
}

/** Bài nên học tiếp: bài đầu tiên chưa hoàn thành mà đang mở; hết bài thì trả về bài cuối. */
export function nextLessonIndex(lessonIds: readonly string[], completed: ReadonlySet<string>): number {
  for (let i = 0; i < lessonIds.length; i++) {
    if (!completed.has(lessonIds[i])) return i;
  }
  return Math.max(0, lessonIds.length - 1);
}

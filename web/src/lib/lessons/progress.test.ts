import { describe, expect, test } from "vitest";
import { isUnlocked, localOnly, mergeProgress, nextLessonIndex } from "./progress";

const IDS = ["a", "b", "c", "d"];

describe("tiến độ Học cơ bản", () => {
  test("khóa cứng: bài đầu luôn mở, bài sau chỉ mở khi bài ngay trước đã xong", () => {
    const none = new Set<string>();
    expect(IDS.map((_, i) => isUnlocked(IDS, none, i))).toEqual([true, false, false, false]);
    const a = new Set(["a"]);
    expect(IDS.map((_, i) => isUnlocked(IDS, a, i))).toEqual([true, true, false, false]);
    // Xong bài c mà chưa xong b (dữ liệu cũ) thì d vẫn mở vì c đã xong; b mở vì a xong; c không mở vì b chưa xong
    const ac = new Set(["a", "c"]);
    expect(IDS.map((_, i) => isUnlocked(IDS, ac, i))).toEqual([true, true, false, true]);
    expect(isUnlocked(IDS, new Set(IDS), 4)).toBe(false);
  });

  test("bài nên học tiếp là bài đầu tiên chưa xong; xong hết thì về bài cuối", () => {
    expect(nextLessonIndex(IDS, new Set())).toBe(0);
    expect(nextLessonIndex(IDS, new Set(["a", "b"]))).toBe(2);
    expect(nextLessonIndex(IDS, new Set(IDS))).toBe(3);
  });

  test("gộp máy chủ với máy: giữ thứ tự máy chủ, thêm bài chỉ có trên máy, bỏ trùng", () => {
    expect(mergeProgress(["a", "b"], ["b", "c", "c"])).toEqual(["a", "b", "c"]);
    expect(localOnly(["a", "b"], ["b", "c", "c"])).toEqual(["c"]);
    expect(localOnly([], [])).toEqual([]);
  });
});

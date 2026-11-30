import { describe, expect, it } from "vitest";
import { coversSong, fromRuns, isPassed, mergeProgress, nextStep, recordRun, sessionPathScore, stepAfter } from "./handPath";

const run = (hand: string, score: number, rangeStart = 0, rangeEnd = 60, difficulty = "easy") => ({
  hand,
  difficulty,
  score,
  rangeStart,
  rangeEnd,
});

describe("lộ trình tay phải -> tay trái -> hai tay", () => {
  it("chỉ tính lượt phủ ít nhất 90% bài", () => {
    expect(coversSong(0, 54, 60)).toBe(true);
    expect(coversSong(0, 53, 60)).toBe(false);
    expect(coversSong(12, 16, 60)).toBe(false);
    expect(coversSong(0, 10, 0)).toBe(false);
  });

  it("lặp một ô nhịp được điểm cao không qua bước", () => {
    const p = recordRun({}, run("right", 100, 10, 14), "easy", 60);
    expect(p).toEqual({});
    expect(nextStep(p)).toBe("right");
  });

  it("giữ điểm cao nhất, bỏ lượt khác độ khó và tay lạ", () => {
    const p = fromRuns(
      [run("right", 70), run("right", 85), run("right", 60), run("left", 99, 0, 60, "normal"), run("guitar", 99)],
      "easy",
      60,
    );
    expect(p).toEqual({ right: 85 });
  });

  it("bước kế tiếp là bước đầu tiên chưa đạt 80 điểm", () => {
    expect(nextStep({})).toBe("right");
    expect(nextStep({ right: 80 })).toBe("left");
    expect(nextStep({ right: 80, left: 79.9 })).toBe("left");
    expect(nextStep({ right: 90, left: 90 })).toBe("both");
    expect(nextStep({ right: 90, left: 90, both: 80 })).toBeNull();
    // Đạt hai tay trước khi đạt tay trái: vẫn gợi ý quay lại tay trái.
    expect(nextStep({ right: 90, both: 95 })).toBe("left");
    expect(isPassed({ left: 80 }, "left")).toBe(true);
  });

  it("chế độ Chờ nốt: bấm vài nốt đúng rồi dừng không được tính 100 điểm", () => {
    // 3 nốt đúng / 40 nốt của bài, không sai lần nào: server lưu overall 100 nhưng bảng kết quả hiện 8.
    expect(sessionPathScore({ mode: "wait", result: { overall: 100, noteAccuracy: 3 / 40, precision: 1 } })).toBeCloseTo(7.5);
    expect(sessionPathScore({ mode: "wait", result: { overall: 90, noteAccuracy: 1, precision: 0.9 } })).toBeCloseTo(90);
    expect(sessionPathScore({ mode: "play", result: { overall: 72, noteAccuracy: 0.9, precision: 0.8 } })).toBe(72);
  });

  it("thứ tự bước và gộp tiến độ máy chủ với tiến độ trên máy", () => {
    expect(stepAfter("right")).toBe("left");
    expect(stepAfter("left")).toBe("both");
    expect(stepAfter("both")).toBeNull();
    expect(mergeProgress({ right: 70, left: 90 }, { right: 85, both: 40 })).toEqual({ right: 85, left: 90, both: 40 });
  });
});

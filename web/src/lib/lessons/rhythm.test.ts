import { describe, expect, test } from "vitest";
import { beatSchedule, DEFAULT_RHYTHM, matchTaps, rhythmPassed } from "./rhythm";

describe("bài tập gõ theo nhịp", () => {
  test("lịch phách 80 BPM: 4 phách đếm vào cách 0,75 giây, rồi 8 phách phải gõ", () => {
    const s = beatSchedule(10, DEFAULT_RHYTHM);
    expect(s.countIn).toEqual([10, 10.75, 11.5, 12.25]);
    expect(s.targets).toHaveLength(8);
    expect(s.targets[0]).toBe(13);
    expect(s.targets[7]).toBeCloseTo(13 + 7 * 0.75, 9);
  });

  test("khớp lần bấm với phách gần nhất trong dung sai, mỗi lần bấm chỉ dùng một lần", () => {
    const targets = [1, 2, 3, 4];
    const got = matchTaps([1.05, 1.95, 3.5], targets, 0.15);
    expect(got[0]).toBeCloseTo(0.05, 9);
    expect(got[1]).toBeCloseTo(-0.05, 9);
    expect(got.slice(2)).toEqual([null, null]);
    // Hai lần bấm sát nhau quanh phách 1: chỉ một lần khớp, lần kia không được tính cho phách 2
    const two = matchTaps([0.95, 1.05], targets, 0.15);
    expect(Math.abs(two[0] ?? 9)).toBeCloseTo(0.05, 9);
    expect(two.slice(1)).toEqual([null, null, null]);
    expect(matchTaps([], targets, 0.15)).toEqual([null, null, null, null]);
  });

  test("đạt khi đúng ít nhất 75% số phách", () => {
    expect(rhythmPassed([0, 0, 0, 0, 0, 0, null, null])).toBe(true); // 6/8
    expect(rhythmPassed([0, 0, 0, 0, 0, null, null, null])).toBe(false); // 5/8
    expect(rhythmPassed([])).toBe(true);
  });
});

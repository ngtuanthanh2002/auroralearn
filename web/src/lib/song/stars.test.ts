import { describe, expect, test } from "vitest";
import { nextStarAt, starsFor } from "./stars";

describe("số sao trong thư viện", () => {
  test("chưa chơi: 0 sao", () => {
    expect(starsFor(null)).toBe(0);
    expect(starsFor(undefined)).toBe(0);
    expect(starsFor({ overall: 100, sessions: 0 })).toBe(0);
  });

  test("đã chơi là có 1 sao dù điểm thấp; mốc 60/75/85/95 thêm sao", () => {
    expect(starsFor({ overall: 10, sessions: 1 })).toBe(1);
    expect(starsFor({ overall: 59.9, sessions: 3 })).toBe(1);
    expect(starsFor({ overall: 60, sessions: 1 })).toBe(2);
    expect(starsFor({ overall: 75, sessions: 1 })).toBe(3);
    expect(starsFor({ overall: 85, sessions: 1 })).toBe(4);
    expect(starsFor({ overall: 95, sessions: 1 })).toBe(5);
    expect(starsFor({ overall: 100, sessions: 1 })).toBe(5);
  });

  test("điểm cần cho sao kế tiếp", () => {
    expect(nextStarAt(1)).toBe(60);
    expect(nextStarAt(4)).toBe(95);
    expect(nextStarAt(5)).toBeNull();
  });
});

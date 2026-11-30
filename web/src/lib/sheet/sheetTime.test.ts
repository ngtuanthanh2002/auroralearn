import { describe, expect, test } from "vitest";
import { secondsToQuarters } from "./sheetTime";

const song = (beats: number[], ts: [number, number] = [4, 4], bpm = 120) => ({
  beats,
  meta: { timeSignature: ts, bpm } as never,
});

describe("giây -> nốt đen (khớp server exporter._seconds_to_quarters)", () => {
  test("lưới phách đều 120 BPM 4/4: 1 giây = 2 nốt đen", () => {
    const q = secondsToQuarters(song([0, 0.5, 1, 1.5, 2]));
    expect(q(0)).toBe(0);
    expect(q(1)).toBeCloseTo(2);
    expect(q(0.75)).toBeCloseTo(1.5);
  });

  test("nhịp ghép 6/8: mỗi phách = 3 móc đơn = 1.5 nốt đen", () => {
    const q = secondsToQuarters(song([0, 1, 2, 3], [6, 8]));
    expect(q(1)).toBeCloseTo(1.5);
  });

  test("lưới phách bắt đầu sau 0 giây: nội suy ngoài lưới như server", () => {
    const q = secondsToQuarters(song([0.5, 1, 1.5, 2]));
    // server: position(0) = 0 + (0 - 0.5)/0.5 = -1 -> origin -1; position(1) = 1 -> (1 - -1) * 1 = 2
    expect(q(1)).toBeCloseTo(2);
  });

  test("không có lưới phách: dùng BPM", () => {
    expect(secondsToQuarters(song([], [4, 4], 90))(2)).toBeCloseTo(3);
  });
});

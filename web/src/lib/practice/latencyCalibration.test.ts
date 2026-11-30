import { describe, expect, test } from "vitest";
import { estimateLatency } from "./latencyCalibration";

describe("estimateLatency", () => {
  const clicks = Array.from({ length: 12 }, (_, i) => 1 + i * 0.5);

  test("trung vị bền với nhấn lệch", () => {
    const taps = clicks.slice(0, 10).map((c, i) => c + 0.06 + (i % 2 ? 0.01 : -0.01));
    taps.push(clicks[10] + 0.2); // lệch nhiều nhưng < nửa phách → vẫn dùng, trung vị không đổi đáng kể
    const r = estimateLatency(taps, clicks, 0.5)!;
    expect(r.offset).toBeCloseTo(0.07, 2);
    expect(r.used).toBe(11);
    expect(r.mad).toBeLessThan(0.02);
  });

  test("loại lần nhấn lệch quá nửa phách và yêu cầu đủ số lần", () => {
    const taps = [1.05, 1.55, 2.05, 5.3];
    const r = estimateLatency(taps, [1, 1.5, 2], 0.5, 3)!;
    expect(r.discarded).toBe(1);
    expect(r.offset).toBeCloseTo(0.05, 9);
    expect(estimateLatency([1.05], [1], 0.5)).toBeNull();
  });
});

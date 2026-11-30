import { describe, expect, it } from "vitest";
import { gridBeatsPerBar, isCompoundMeter } from "./meter";

describe("gridBeatsPerBar", () => {
  it("nhịp đơn: bằng tử số; nhịp ghép: tử số chia 3 (khớp analyzer grid_beats_per_bar)", () => {
    const cases: [[number, number], number][] = [
      [[2, 4], 2],
      [[3, 4], 3],
      [[4, 4], 4],
      [[6, 8], 2],
      [[9, 8], 3],
      [[12, 8], 4],
      [[6, 4], 2],
      [[3, 8], 3],
    ];
    for (const [ts, want] of cases) expect(gridBeatsPerBar(ts)).toBe(want);
    expect(isCompoundMeter([6, 8])).toBe(true);
    expect(isCompoundMeter([3, 4])).toBe(false);
  });
});

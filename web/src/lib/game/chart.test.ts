import { describe, expect, test } from "vitest";
import { LiveScorer, maxScore, scoreTaps, type ChartNote } from "./chart";

// CÙNG ví dụ với server/tests/test_game.py (test_cham_diem_*): đổi công thức ở một phía là test phía kia lộ ra.
const CHART: ChartNote[] = [
  { t: 0, lane: 0 },
  { t: 0.5, lane: 1 },
  { t: 1, lane: 2 },
  { t: 1.5, lane: 3 },
];

describe("scoreTaps (bản sao của máy chủ)", () => {
  test("perfect, good, trượt, bấm thừa và combo", () => {
    const r = scoreTaps(CHART, [
      { t: 0.01, lane: 0 },
      { t: 0.6, lane: 1 },
      { t: 1.3, lane: 2 },
    ]);
    expect([r.perfect, r.good, r.miss, r.extra]).toEqual([1, 1, 2, 1]);
    expect(r.score).toBe(141); // 100 + 60 x 1.02 = 161.2, trừ 20 vì bấm thừa
    expect(r.maxCombo).toBe(2);
    expect(r.accuracy).toBeCloseTo(1.6 / 4, 9);
  });

  test("toàn perfect bằng maxScore; sai làn không tính", () => {
    const r = scoreTaps(
      CHART,
      CHART.map((n) => ({ t: n.t, lane: n.lane })),
    );
    expect(r.score).toBe(maxScore(4));
    expect(maxScore(4)).toBe(100 + 102 + 104 + 106);
    expect(r.miss).toBe(0);
    const wrong = scoreTaps(
      CHART,
      CHART.map((n) => ({ t: n.t, lane: (n.lane + 1) % 4 })),
    );
    expect([wrong.perfect, wrong.miss, wrong.extra, wrong.score]).toEqual([0, 4, 4, 0]);
  });
});

describe("LiveScorer", () => {
  test("advance đánh dấu trượt đúng lúc và chỉ một lần", () => {
    const s = new LiveScorer(CHART);
    expect(s.advance(0.1)).toEqual([]); // nốt 0 còn trong cửa sổ GOOD (0.14)
    expect(s.advance(0.2)).toEqual([0]);
    expect(s.advance(0.3)).toEqual([]);
    expect(s.state.miss).toBe(1);
    expect(s.tap(0.5, 1).judgement).toBe("perfect");
    expect(s.state.combo).toBe(1);
    s.advance(10);
    expect(s.state.miss).toBe(3);
    expect(s.state.combo).toBe(0);
  });
});

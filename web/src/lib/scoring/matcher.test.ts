import { describe, expect, test } from "vitest";
import { alignSequences, computeTimingStats, LiveScorer, scorePerformance, type ExpectedNote, type PlayedNote } from "./matcher";

const W = { early: 0.2, late: 0.3 };

function note(id: string, midi: number, start: number): ExpectedNote {
  return { id, midi, start, duration: 0.4 };
}
function play(midi: number, time: number): PlayedNote {
  return { midi, time, velocity: 0.8 };
}

describe("alignSequences", () => {
  test("tối ưu toàn cục, không bị bẫy tham lam", () => {
    // Tham lam theo |dt| nhỏ nhất sẽ ghép e2-p1 (0.05) rồi e1-p2 (0.25) = 0.30.
    // Tối ưu: e1-p1 (0.15) + e2-p2 (0.05) = 0.20.
    const pairs = alignSequences([1.0, 1.2], [1.15, 1.25], W);
    expect(pairs).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  test("ưu tiên số cặp khớp tối đa", () => {
    const pairs = alignSequences([1.0, 1.4], [1.1], W);
    expect(pairs).toEqual([[0, 0]]);
  });

  test("tôn trọng cửa sổ bất đối xứng", () => {
    expect(alignSequences([1.0], [0.75], W)).toEqual([]); // sớm 0.25 > early 0.2
    expect(alignSequences([1.0], [1.3], W)).toEqual([[0, 0]]); // trễ 0.3 = late
  });

  test("chia đoạn độc lập vẫn đúng với dãy dài", () => {
    const e = Array.from({ length: 2000 }, (_, i) => i * 0.5);
    const p = e.map((t) => t + 0.02);
    const pairs = alignSequences(e, p, W);
    expect(pairs).toHaveLength(2000);
    expect(pairs.every(([a, b]) => a === b)).toBe(true);
  });
});

describe("scorePerformance", () => {
  test("phân loại đúng / sai cao độ / thiếu / thừa", () => {
    const expected = [note("a", 60, 1), note("b", 62, 2), note("c", 64, 3), note("d", 65, 4)];
    const played = [play(60, 1.05), play(63, 2.02), play(71, 5.5), play(65, 3.95)];
    const r = scorePerformance(expected, played, { window: W });

    expect(r.hits.map((h) => h.expectedId).sort()).toEqual(["a", "d"]);
    expect(r.wrong).toHaveLength(1);
    expect(r.wrong[0]).toMatchObject({ expectedId: "b", expectedMidi: 62, playedMidi: 63 });
    expect(r.missedIds).toEqual(["c"]);
    expect(r.extraIndices).toEqual([2]);
    expect(r.noteAccuracy).toBeCloseTo(0.5);
    expect(r.precision).toBeCloseTo(0.5);
  });

  test("hợp âm: mỗi nốt được ghép riêng", () => {
    const expected = [note("c", 60, 1), note("e", 64, 1), note("g", 67, 1)];
    const played = [play(67, 1.01), play(60, 1.0), play(64, 1.03)];
    const r = scorePerformance(expected, played, { window: W });
    expect(r.hits).toHaveLength(3);
    expect(r.overall).toBe(100);
  });

  test("bài trống / không chơi gì", () => {
    const r = scorePerformance([note("a", 60, 1)], [], { window: W });
    expect(r.missedIds).toEqual(["a"]);
    expect(r.overall).toBe(0);
  });
});

describe("computeTimingStats", () => {
  test("phát hiện chậm dần", () => {
    const times = [0, 1, 2, 3, 4];
    const offsets = [0, 0.01, 0.02, 0.03, 0.04];
    const s = computeTimingStats(offsets, times, 0.05);
    expect(s.driftSlope).toBeCloseTo(0.01, 10);
    expect(s.meanOffset).toBeCloseTo(0.02, 10);
    expect(s.onTimeRatio).toBe(1);
  });
});

describe("LiveScorer", () => {
  test("hit, wrong, extra, missed", () => {
    const scorer = new LiveScorer([note("a", 60, 1), note("b", 62, 2)], W);
    expect(scorer.noteOn(60, 1.02)).toMatchObject({ kind: "hit" });
    expect(scorer.noteOn(60, 1.03)).toMatchObject({ kind: "extra" }); // nốt a đã khớp
    expect(scorer.noteOn(63, 2.0)).toMatchObject({ kind: "wrong" });
    expect(scorer.advance(2.2)).toEqual([]);
    expect(scorer.advance(2.31).map((n) => n.id)).toEqual(["b"]);
  });
});

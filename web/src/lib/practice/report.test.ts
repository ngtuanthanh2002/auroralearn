import { describe, expect, test } from "vitest";
import { scorePerformance } from "@/lib/scoring/matcher";
import type { SongNote } from "@/lib/song/types";
import { barIndexAt, buildSessionNoteEvents, dominantSource, dominantSourceOf, findWeakBars, type PlayedDetail } from "./report";

describe("dominantSourceOf (chế độ chờ)", () => {
  test("lấy nguồn bấm nhiều nhất, rỗng thì pointer", () => {
    expect(dominantSourceOf(["camera", "midi", "camera"])).toBe("camera");
    expect(dominantSourceOf([])).toBe("pointer");
  });
});

const downbeats = [0, 2, 4, 6];
const notes: SongNote[] = [
  { id: "a", midi: 60, start: 0, duration: 0.5, velocity: 0.8, hand: "right", finger: 1 },
  { id: "b", midi: 62, start: 2, duration: 0.5, velocity: 0.8, hand: "right", finger: 2 },
  { id: "c", midi: 64, start: 2.5, duration: 0.5, velocity: 0.8, hand: "right", finger: 3 },
  { id: "d", midi: 65, start: 4, duration: 0.5, velocity: 0.8, hand: "right", finger: 4 },
];

describe("barIndexAt", () => {
  test("biên và giữa ô", () => {
    expect(barIndexAt(-1, downbeats)).toBe(0);
    expect(barIndexAt(0, downbeats)).toBe(0);
    expect(barIndexAt(1.99, downbeats)).toBe(0);
    expect(barIndexAt(2, downbeats)).toBe(1);
    expect(barIndexAt(7, downbeats)).toBe(3);
  });
});

describe("findWeakBars + session events", () => {
  const played: PlayedDetail[] = [
    { midi: 60, time: 0.01, velocity: 0.8, source: "midi" },
    { midi: 63, time: 2.02, velocity: 0.8, source: "midi", detectedFinger: 2 },
    { midi: 65, time: 4.0, velocity: 0.8, source: "keyboard" },
    { midi: 72, time: 6.5, velocity: 0.8, source: "midi" },
  ];
  const result = scorePerformance(notes, played, { window: { early: 0.2, late: 0.3 } });

  test("ô 1 có 2 lỗi (sai b, thiếu c) được xếp đầu", () => {
    const weak = findWeakBars(notes, result, downbeats, 8);
    expect(weak).toHaveLength(1);
    expect(weak[0]).toMatchObject({ bar: 1, start: 2, end: 4, errors: 2, total: 2 });
  });

  test("sự kiện đầy đủ 4 loại", () => {
    const events = buildSessionNoteEvents(notes, played, result);
    const kinds = events.map((e) => e.kind).sort();
    expect(kinds).toEqual(["extra", "hit", "hit", "missed", "wrong"]);
    expect(events.find((e) => e.kind === "wrong")).toMatchObject({ expectedMidi: 62, playedMidi: 63, detectedFinger: 2, suggestedFinger: 2 });
  });

  test("nguồn input chính", () => {
    expect(dominantSource(played)).toBe("midi");
  });
});

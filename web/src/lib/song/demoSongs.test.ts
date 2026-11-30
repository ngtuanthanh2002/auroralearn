import { describe, expect, test } from "vitest";
import { buildOdeToJoy } from "./demoSongs";

describe("demo Ode to Joy", () => {
  const song = buildOdeToJoy();

  test("giai điệu đủ 8 ô nhịp 4/4 = 32 phách", () => {
    const melody = song.tracks.find((t) => t.role === "melody")!;
    const last = melody.notes[melody.notes.length - 1];
    const beat = 60 / song.meta.bpm;
    // nốt cuối (trắng) bắt đầu ở phách 30
    expect(last.start / beat).toBeCloseTo(30, 9);
    expect(song.meta.durationSec).toBeCloseTo(32 * beat, 9);
    expect(melody.notes).toHaveLength(30);
  });

  test("mọi bản phối: id duy nhất, sắp xếp theo thời gian, nằm trong bài, có tay & ngón", () => {
    for (const diff of ["easy", "normal", "hard"] as const) {
      const notes = song.arrangements.piano[diff]!.notes;
      expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
      for (let i = 1; i < notes.length; i++) expect(notes[i].start).toBeGreaterThanOrEqual(notes[i - 1].start);
      for (const n of notes) {
        expect(n.start + n.duration).toBeLessThanOrEqual(song.meta.durationSec + 1e-9);
        expect(n.hand).toBeDefined();
        expect(n.finger).toBeGreaterThanOrEqual(1);
      }
    }
  });

  test("hợp âm phủ kín bài không chồng lấn", () => {
    expect(song.chords[0].start).toBe(0);
    for (let i = 1; i < song.chords.length; i++) expect(song.chords[i].start).toBeCloseTo(song.chords[i - 1].end, 9);
    expect(song.chords[song.chords.length - 1].end).toBeCloseTo(song.meta.durationSec, 9);
  });
});

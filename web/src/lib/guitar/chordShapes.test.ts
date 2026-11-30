import { describe, expect, test } from "vitest";
import { findShape, loadGuitarDb, parseChordLabel, shapeMidi } from "./chordShapes";

describe("shapeMidi", () => {
  // Hai thế bấm C trưởng lấy nguyên từ chords-db (kèm trường midi của DB để đối chiếu).
  test("C mở: [-1,3,2,0,1,0] baseFret 1", () => {
    expect(shapeMidi([-1, 3, 2, 0, 1, 0], 1)).toEqual([48, 52, 55, 60, 64]);
  });
  test("C chặn: [1,1,3,3,3,1] baseFret 3", () => {
    expect(shapeMidi([1, 1, 3, 3, 3, 1], 3)).toEqual([43, 48, 55, 60, 64, 67]);
  });
});

describe("parseChordLabel", () => {
  test("các dạng nhãn", () => {
    expect(parseChordLabel("C")).toEqual({ dbKey: "C", suffix: "major", bass: null });
    expect(parseChordLabel("Am")).toEqual({ dbKey: "A", suffix: "minor", bass: null });
    expect(parseChordLabel("F#m7")).toEqual({ dbKey: "Fsharp", suffix: "m7", bass: null });
    expect(parseChordLabel("Bbmaj7")).toEqual({ dbKey: "Bb", suffix: "maj7", bass: null });
    expect(parseChordLabel("C/E")).toEqual({ dbKey: "C", suffix: "major", bass: "E" });
    expect(parseChordLabel("Hm")).toBeNull();
    expect(parseChordLabel("Cxyz")).toBeNull();
  });
});

describe("findShape với DB thật", () => {
  test("midi tính được khớp trường midi của DB cho mọi thế bấm của vài hợp âm", async () => {
    const db = await loadGuitarDb();
    for (const key of ["C", "G", "A", "Fsharp", "Bb"]) {
      for (const chord of db.chords[key]) {
        for (const pos of chord.positions) {
          if (!pos.midi) continue;
          expect(shapeMidi(pos.frets, pos.baseFret)).toEqual(pos.midi);
        }
      }
    }
  });

  test("tra G và Am", async () => {
    const db = await loadGuitarDb();
    expect(findShape("G", db)).not.toBeNull();
    expect(findShape("Am", db)?.midi.length).toBeGreaterThanOrEqual(4);
    expect(findShape("N", db)).toBeNull();
  });
});

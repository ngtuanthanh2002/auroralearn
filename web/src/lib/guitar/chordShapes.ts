import type { GuitarChordShape } from "@/lib/song/types";

/**
 * Tra thế bấm guitar từ @tombatossals/chords-db (MIT).
 * Cấu trúc đã kiểm tra trên lib/guitar.json v0.5.1: { main, tunings.standard, keys, suffixes, chords: { [key]: [{ key, suffix, positions }] } }.
 * Khoá trong `chords` dùng "Csharp"/"Fsharp"; các nốt thăng/giáng khác dùng Eb, Ab, Bb.
 * `frets` tương đối theo `baseFret`: fret > 0 → phím thật = baseFret + fret − 1; 0 = dây buông; −1 = không gảy.
 */

/** Dây buông chuẩn E2 A2 D3 G3 B3 E4 (tunings.standard của chords-db). */
export const STANDARD_TUNING_MIDI = [40, 45, 50, 55, 59, 64] as const;

export interface DbPosition {
  frets: number[];
  fingers: number[];
  baseFret: number;
  barres: number[];
  midi?: number[];
  capo?: boolean;
}

export interface DbChord {
  key: string;
  suffix: string;
  positions: DbPosition[];
}

export interface GuitarDb {
  chords: Record<string, DbChord[]>;
}

const ROOT_TO_DB_KEY: Record<string, string> = {
  C: "C",
  "C#": "Csharp",
  Db: "Csharp",
  D: "D",
  "D#": "Eb",
  Eb: "Eb",
  E: "E",
  F: "F",
  "F#": "Fsharp",
  Gb: "Fsharp",
  G: "G",
  "G#": "Ab",
  Ab: "Ab",
  A: "A",
  "A#": "Bb",
  Bb: "Bb",
  B: "B",
};

/** Hậu tố nhãn hợp âm thường gặp → suffix của chords-db. */
const SUFFIX_MAP: Record<string, string> = {
  "": "major",
  M: "major",
  maj: "major",
  m: "minor",
  min: "minor",
  "7": "7",
  maj7: "maj7",
  M7: "maj7",
  m7: "m7",
  dim: "dim",
  dim7: "dim7",
  m7b5: "m7b5",
  aug: "aug",
  sus2: "sus2",
  sus4: "sus4",
  "6": "6",
  m6: "m6",
  "9": "9",
  m9: "m9",
  add9: "add9",
};

export function parseChordLabel(label: string): { dbKey: string; suffix: string; bass: string | null } | null {
  const m = /^([A-G](?:#|b)?)([^/]*)(?:\/([A-G](?:#|b)?))?$/.exec(label.trim());
  if (!m) return null;
  const dbKey = ROOT_TO_DB_KEY[m[1]];
  const suffix = SUFFIX_MAP[m[2]];
  if (!dbKey || !suffix) return null;
  return { dbKey, suffix, bass: m[3] ?? null };
}

export function shapeMidi(frets: readonly number[], baseFret: number, tuning: readonly number[] = STANDARD_TUNING_MIDI): number[] {
  const out: number[] = [];
  frets.forEach((f, i) => {
    if (f < 0) return;
    out.push(f === 0 ? tuning[i] : tuning[i] + baseFret + f - 1);
  });
  return out;
}

/** Nốt MIDI theo từng dây (index 0 = dây 6 trầm), null nếu dây không gảy. */
export function shapeMidiByString(frets: readonly number[], baseFret: number, tuning: readonly number[] = STANDARD_TUNING_MIDI): (number | null)[] {
  return frets.map((f, i) => (f < 0 ? null : f === 0 ? tuning[i] : tuning[i] + baseFret + f - 1));
}

/** Thế bấm đầu tiên (thường là thế dễ nhất ở vị trí thấp). Slash chord không có trong DB thì bỏ phần bass. */
export function findShape(label: string, db: GuitarDb, positionIndex = 0): GuitarChordShape | null {
  if (label === "N") return null;
  const parsed = parseChordLabel(label);
  if (!parsed) return null;
  const list = db.chords[parsed.dbKey] ?? [];
  const slashSuffix = parsed.bass ? (parsed.suffix === "minor" ? `m/${parsed.bass}` : `/${parsed.bass}`) : null;
  const entry = (slashSuffix && list.find((c) => c.suffix === slashSuffix)) || list.find((c) => c.suffix === parsed.suffix);
  const pos = entry?.positions[Math.min(positionIndex, (entry?.positions.length ?? 1) - 1)];
  if (!pos) return null;
  return {
    frets: [...pos.frets],
    fingers: [...pos.fingers],
    baseFret: pos.baseFret,
    barres: [...pos.barres],
    midi: shapeMidi(pos.frets, pos.baseFret),
  };
}

let dbPromise: Promise<GuitarDb> | null = null;
/** Nạp DB lười (~238KB) để không làm nặng bundle ban đầu. */
export function loadGuitarDb(): Promise<GuitarDb> {
  dbPromise ??= import("@tombatossals/chords-db/lib/guitar.json").then((m) => (m.default ?? m) as unknown as GuitarDb);
  return dbPromise;
}

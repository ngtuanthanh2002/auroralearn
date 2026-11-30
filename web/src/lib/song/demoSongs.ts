/**
 * Bài demo tích hợp sẵn (không cần server): "Ode to Joy" - L. v. Beethoven, Giao hưởng số 9 (1824), phạm vi công cộng.
 * Giai điệu nằm trọn thế tay Đô (C4–G4) → ngón tay phải: C=1, D=2, E=3, F=4, G=5.
 * Hòa âm tay trái là bản phối đơn giản do dự án tự viết (C / G).
 */
import type { ChordEvent, Difficulty, Finger, GuitarChordEvent, Hand, PianoArrangement, Song, SongNote } from "./types";

const BPM = 100;
const BEAT = 60 / BPM;
const BEATS_PER_BAR = 4;
const BARS = 8;

type Step = [midi: number, beats: number];

// 8 ô nhịp 4/4. Số phách: 1 = đen, 1.5 = đen chấm, 0.5 = móc đơn, 2 = trắng.
const MELODY: Step[] = [
  [64, 1], [64, 1], [65, 1], [67, 1],
  [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1],
  [64, 1.5], [62, 0.5], [62, 2],
  [64, 1], [64, 1], [65, 1], [67, 1],
  [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1],
  [62, 1.5], [60, 0.5], [60, 2],
];

const RH_FINGER: Record<number, Finger> = { 60: 1, 62: 2, 64: 3, 65: 4, 67: 5 };

/** Hợp âm theo nửa ô nhịp (2 phách): 16 ô. */
const CHORD_PLAN: ("C" | "G")[] = ["C", "C", "G", "G", "C", "C", "G", "G", "C", "C", "G", "G", "C", "C", "G", "C"];

const LH = {
  C: { root: { midi: 48, finger: 5 as Finger }, triad: [[48, 5], [52, 3], [55, 1]] as [number, Finger][], alberti: [[48, 5], [55, 1], [52, 3], [55, 1]] as [number, Finger][] },
  G: { root: { midi: 55, finger: 1 as Finger }, triad: [[47, 5], [50, 3], [55, 1]] as [number, Finger][], alberti: [[47, 5], [55, 1], [50, 3], [55, 1]] as [number, Finger][] },
};

const PIANO_CHORD_MIDI = { C: [48, 52, 55], G: [43, 47, 50] };

function makeNote(id: string, midi: number, startBeat: number, beats: number, hand: Hand, finger: Finger, velocity = 0.8): SongNote {
  // Nốt ngắn hơn giá trị lý thuyết một chút (legato ~95%) để phím nhả trước nốt kế tiếp.
  return { id, midi, start: startBeat * BEAT, duration: beats * BEAT * 0.95, velocity, hand, finger };
}

function melodyNotes(prefix: string): SongNote[] {
  const notes: SongNote[] = [];
  let beat = 0;
  MELODY.forEach(([midi, beats], i) => {
    notes.push(makeNote(`${prefix}-rh-${i}`, midi, beat, beats, "right", RH_FINGER[midi]));
    beat += beats;
  });
  return notes;
}

function leftHand(difficulty: Difficulty): SongNote[] {
  const notes: SongNote[] = [];
  CHORD_PLAN.forEach((chord, half) => {
    const startBeat = half * 2;
    const shape = LH[chord];
    if (difficulty === "easy") {
      // Nốt gốc mỗi ô nhịp (chỉ ở nửa đầu ô, trừ ô cuối có đổi hợp âm).
      const isBarStart = half % 2 === 0;
      const changes = half > 0 && CHORD_PLAN[half - 1] !== chord;
      if (isBarStart || changes) {
        const beats = isBarStart && CHORD_PLAN[half + 1] === chord ? 4 : 2;
        notes.push(makeNote(`${difficulty}-lh-${half}`, shape.root.midi, startBeat, beats, "left", shape.root.finger, 0.6));
      }
    } else if (difficulty === "normal") {
      shape.triad.forEach(([midi, finger], k) =>
        notes.push(makeNote(`${difficulty}-lh-${half}-${k}`, midi, startBeat, 2, "left", finger, 0.55)),
      );
    } else {
      shape.alberti.forEach(([midi, finger], k) =>
        notes.push(makeNote(`${difficulty}-lh-${half}-${k}`, midi, startBeat + k * 0.5, 0.5, "left", finger, 0.5)),
      );
    }
  });
  return notes;
}

function arrangement(difficulty: Difficulty): PianoArrangement {
  const notes = [...melodyNotes(difficulty), ...leftHand(difficulty)].sort((a, b) => a.start - b.start || a.midi - b.midi);
  return { difficulty, notes };
}

export function buildOdeToJoy(): Song {
  const totalBeats = BARS * BEATS_PER_BAR;
  const beats = Array.from({ length: totalBeats }, (_, i) => i * BEAT);
  const downbeats = beats.filter((_, i) => i % BEATS_PER_BAR === 0);

  const chords: ChordEvent[] = CHORD_PLAN.map((label, half) => ({
    start: half * 2 * BEAT,
    end: (half + 1) * 2 * BEAT,
    label,
    midi: PIANO_CHORD_MIDI[label],
  }));

  const guitar: GuitarChordEvent[] = chords.map((c) => ({
    start: c.start,
    end: c.end,
    label: c.label,
    shape: null, // frontend tra thế bấm từ chords-db
    strum: "D-DU-UDU", // một ô nhịp 4/4
  }));

  return {
    schemaVersion: 1,
    id: "demo-ode-to-joy",
    meta: {
      title: "Ode to Joy (Khúc hoan ca)",
      artist: "Ludwig van Beethoven",
      source: "demo",
      durationSec: totalBeats * BEAT,
      bpm: BPM,
      timeSignature: [4, 4],
      key: "C major",
    },
    beats,
    downbeats,
    tracks: [
      { id: "melody", name: "Giai điệu", role: "melody", notes: melodyNotes("track") },
      { id: "accompaniment", name: "Đệm", role: "accompaniment", notes: leftHand("normal") },
    ],
    chords,
    arrangements: {
      piano: { easy: arrangement("easy"), normal: arrangement("normal"), hard: arrangement("hard") },
      guitar,
    },
  };
}

export const DEMO_SONGS: { id: string; build: () => Song }[] = [{ id: "demo-ode-to-joy", build: buildOdeToJoy }];

export function getDemoSong(id: string): Song | null {
  return DEMO_SONGS.find((s) => s.id === id)?.build() ?? null;
}

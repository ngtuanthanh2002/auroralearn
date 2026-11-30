import { PIANO_MAX_MIDI, PIANO_MIN_MIDI } from "@/lib/music/notes";
import type { Finger, Hand, SongNote } from "@/lib/song/types";

/** Thao tác chỉnh sửa nốt thuần (bất biến) - dùng cho piano-roll editor. */

export interface GridSpec {
  bpm: number;
  /** Số ô trên một phách (4 = móc kép). */
  subdivision: number;
}

export function gridStep(g: GridSpec): number {
  return 60 / g.bpm / g.subdivision;
}

export function snapTime(t: number, g: GridSpec): number {
  const step = gridStep(g);
  return Math.max(0, Math.round(t / step) * step);
}

const byStart = (a: SongNote, b: SongNote) => a.start - b.start || a.midi - b.midi;

let idCounter = 0;
export function newNoteId(existing: ReadonlySet<string>, prefix = "edit"): string {
  let id: string;
  do {
    idCounter++;
    id = `${prefix}-${idCounter}`;
  } while (existing.has(id));
  return id;
}

export function addNote(notes: readonly SongNote[], partial: { midi: number; start: number; duration: number; hand?: Hand; velocity?: number }, g: GridSpec): { notes: SongNote[]; id: string } {
  const id = newNoteId(new Set(notes.map((n) => n.id)));
  const start = snapTime(partial.start, g);
  const duration = Math.max(gridStep(g), snapTime(partial.duration, g));
  const note: SongNote = {
    id,
    midi: clampMidi(partial.midi),
    start,
    duration,
    velocity: partial.velocity ?? 0.8,
    hand: partial.hand ?? (partial.midi < 60 ? "left" : "right"),
  };
  return { notes: [...notes, note].sort(byStart), id };
}

/** Dời các nốt đã chọn; độ dời thời gian được làm tròn theo lưới để giữ nguyên nhịp tương đối giữa các nốt. */
export function moveNotes(notes: readonly SongNote[], ids: ReadonlySet<string>, dt: number, dMidi: number, g: GridSpec): SongNote[] {
  const step = gridStep(g);
  const snappedDt = Math.round(dt / step) * step;
  const selected = notes.filter((n) => ids.has(n.id));
  const minStart = Math.min(...selected.map((n) => n.start));
  const effectiveDt = Math.max(snappedDt, -minStart);
  return notes
    .map((n) => (ids.has(n.id) ? { ...n, start: n.start + effectiveDt, midi: clampMidi(n.midi + dMidi) } : n))
    .sort(byStart);
}

export function resizeNote(notes: readonly SongNote[], id: string, newEnd: number, g: GridSpec): SongNote[] {
  return notes.map((n) => {
    if (n.id !== id) return n;
    const end = snapTime(newEnd, g);
    return { ...n, duration: Math.max(gridStep(g), end - n.start) };
  });
}

export function deleteNotes(notes: readonly SongNote[], ids: ReadonlySet<string>): SongNote[] {
  return notes.filter((n) => !ids.has(n.id));
}

export function setNoteProps(notes: readonly SongNote[], ids: ReadonlySet<string>, props: { hand?: Hand; finger?: Finger; velocity?: number }): SongNote[] {
  return notes.map((n) => (ids.has(n.id) ? { ...n, ...props } : n));
}

function clampMidi(m: number): number {
  return Math.min(PIANO_MAX_MIDI, Math.max(PIANO_MIN_MIDI, Math.round(m)));
}

/** Lịch sử hoàn tác/làm lại dạng ảnh chụp. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];

  constructor(
    private present: T,
    private readonly limit = 100,
  ) {}

  get current(): T {
    return this.present;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  push(next: T): void {
    this.past.push(this.present);
    if (this.past.length > this.limit) this.past.shift();
    this.present = next;
    this.future = [];
  }

  undo(): T {
    const prev = this.past.pop();
    if (prev !== undefined) {
      this.future.push(this.present);
      this.present = prev;
    }
    return this.present;
  }

  redo(): T {
    const next = this.future.pop();
    if (next !== undefined) {
      this.past.push(this.present);
      this.present = next;
    }
    return this.present;
  }
}

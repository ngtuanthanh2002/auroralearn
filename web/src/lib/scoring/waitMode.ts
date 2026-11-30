/**
 * Wait mode: bài dừng lại tại mỗi nhóm nốt (nốt đơn hoặc hợp âm) cho đến khi người chơi nhấn đủ.
 * Nhóm hợp âm = các nốt bắt đầu cách nốt đầu nhóm ≤ `tolerance` giây.
 * Hợp âm được chấp nhận khi đã nhấn đủ các nốt (không bắt buộc giữ cùng lúc).
 */
import type { ExpectedNote } from "./matcher";

export interface NoteGroup {
  start: number;
  notes: ExpectedNote[];
}

export function groupSimultaneous(notes: readonly ExpectedNote[], tolerance = 0.03): NoteGroup[] {
  const sorted = [...notes].sort((a, b) => a.start - b.start || a.midi - b.midi);
  const groups: NoteGroup[] = [];
  for (const n of sorted) {
    const last = groups[groups.length - 1];
    if (last && n.start - last.start <= tolerance) last.notes.push(n);
    else groups.push({ start: n.start, notes: [n] });
  }
  return groups;
}

export type WaitModeEvent =
  | { kind: "accepted"; note: ExpectedNote; groupCompleted: boolean }
  | { kind: "wrong"; midi: number }
  | { kind: "finished" };

export class WaitModeController {
  private readonly groups: NoteGroup[];
  private groupIndex = 0;
  private pending = new Map<number, ExpectedNote>();

  constructor(notes: readonly ExpectedNote[], tolerance = 0.03) {
    this.groups = groupSimultaneous(notes, tolerance);
    this.loadGroup();
  }

  get index(): number {
    return this.groupIndex;
  }

  get groupCount(): number {
    return this.groups.length;
  }

  get currentGroup(): NoteGroup | null {
    return this.groups[this.groupIndex] ?? null;
  }

  get pendingMidis(): number[] {
    return [...this.pending.keys()];
  }

  get finished(): boolean {
    return this.groupIndex >= this.groups.length;
  }

  noteOn(midi: number): WaitModeEvent {
    if (this.finished) return { kind: "finished" };
    const note = this.pending.get(midi);
    if (!note) return { kind: "wrong", midi };
    this.pending.delete(midi);
    const groupCompleted = this.pending.size === 0;
    if (groupCompleted) {
      this.groupIndex++;
      this.loadGroup();
    }
    return { kind: "accepted", note, groupCompleted };
  }

  /** Nhảy tới nhóm đầu tiên bắt đầu tại hoặc sau `time`. */
  seek(time: number): void {
    let i = 0;
    while (i < this.groups.length && this.groups[i].start < time - 1e-9) i++;
    this.groupIndex = i;
    this.loadGroup();
  }

  private loadGroup(): void {
    this.pending = new Map();
    const group = this.groups[this.groupIndex];
    if (!group) return;
    for (const n of group.notes) this.pending.set(n.midi, n);
  }
}

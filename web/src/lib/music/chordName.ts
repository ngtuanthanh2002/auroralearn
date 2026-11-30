import { Chord } from "tonal";
import { pitchClass } from "./notes";

const PC_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/**
 * Tên hợp âm từ các nốt đang giữ (Tonal Chord.detect). Nốt trầm nhất được đưa lên đầu để nhận đảo phím.
 * Trả null khi < 3 cao độ khác nhau hoặc không nhận ra.
 */
export function detectChordName(midis: readonly number[]): string | null {
  const sorted = [...midis].sort((a, b) => a - b);
  const pcs: string[] = [];
  for (const m of sorted) {
    const name = PC_SHARP[pitchClass(m)];
    if (!pcs.includes(name)) pcs.push(name);
  }
  if (pcs.length < 3) return null;
  const found = Chord.detect(pcs);
  if (found.length === 0) return null;
  return prettifyChord(found[0]);
}

/** Tonal dùng "CM" cho hợp âm trưởng; hiển thị quen thuộc hơn là "C". */
export function prettifyChord(name: string): string {
  return name.replace(/^([A-G][#b]?)M(\/|$)/, "$1$2");
}

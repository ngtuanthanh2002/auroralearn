export const NOTE_VI = ["Đô", "Đô#", "Rê", "Rê#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"] as const;
export const NOTE_LETTER = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

const BLACK = new Set([1, 3, 6, 8, 10]);

export const isBlackKey = (midi: number) => BLACK.has(((midi % 12) + 12) % 12);
export const octaveOf = (midi: number) => Math.floor(midi / 12) - 1;

export type LabelStyle = "vi" | "letter" | "both";

/** "Đô" | "C4" | "Đô · C4" */
export function noteLabel(midi: number, style: LabelStyle = "both"): string {
  const pc = ((midi % 12) + 12) % 12;
  const vi = NOTE_VI[pc];
  const letter = `${NOTE_LETTER[pc]}${octaveOf(midi)}`;
  if (style === "vi") return vi;
  if (style === "letter") return letter;
  return `${vi} · ${letter}`;
}

export interface KeyRect {
  midi: number;
  black: boolean;
  /** vị trí tính theo đơn vị "phím trắng" */
  x: number;
  width: number;
}

/** Dựng layout bàn phím: phím trắng rộng 1 đơn vị, phím đen rộng 0.62 nằm giữa hai phím trắng. */
export function buildKeyboardLayout(low: number, high: number) {
  const keys: KeyRect[] = [];
  let whiteIndex = 0;
  for (let midi = low; midi <= high; midi++) {
    if (isBlackKey(midi)) {
      const w = 0.62;
      keys.push({ midi, black: true, x: whiteIndex - w / 2, width: w });
    } else {
      keys.push({ midi, black: false, x: whiteIndex, width: 1 });
      whiteIndex++;
    }
  }
  return { keys, whiteCount: whiteIndex };
}

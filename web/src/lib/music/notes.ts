/**
 * Tiện ích nốt nhạc: MIDI ↔ tên nốt (chữ cái & solfège tiếng Việt) và bố cục phím đàn.
 * Quy ước: MIDI 60 = C4 (Đô giữa), dải piano 88 phím = MIDI 21 (A0) … 108 (C8).
 */

export const PIANO_MIN_MIDI = 21;
export const PIANO_MAX_MIDI = 108;
export const MIDDLE_C = 60;

const LETTER_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const SOLFEGE_VI = ["Đô", "Đô#", "Rê", "Rê#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"] as const;
const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

export type NoteLabelStyle = "vi" | "letter" | "both" | "none";

export function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

export function octaveOf(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

export function isBlackKey(midi: number): boolean {
  return BLACK_PITCH_CLASSES.has(pitchClass(midi));
}

/** "C4", "F#3" */
export function letterName(midi: number): string {
  return `${LETTER_SHARP[pitchClass(midi)]}${octaveOf(midi)}`;
}

/** "Đô", "Fa#" (không kèm quãng tám) */
export function solfegeName(midi: number): string {
  return SOLFEGE_VI[pitchClass(midi)];
}

export function formatNoteLabel(midi: number, style: NoteLabelStyle): string {
  switch (style) {
    case "vi":
      return solfegeName(midi);
    case "letter":
      return letterName(midi);
    case "both":
      return `${solfegeName(midi)} · ${letterName(midi)}`;
    case "none":
      return "";
  }
}

/** Tần số chuẩn A4 = 440 Hz. */
export function midiToFrequency(midi: number, a4 = 440): number {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidiFloat(freq: number, a4 = 440): number {
  return 69 + 12 * Math.log2(freq / a4);
}

export interface KeyRect {
  midi: number;
  black: boolean;
  /** Toạ độ theo đơn vị "bề rộng phím trắng" tính từ mép trái dải phím. */
  x: number;
  width: number;
}

export interface KeyboardLayout {
  lowMidi: number;
  highMidi: number;
  whiteKeyCount: number;
  keys: KeyRect[];
}

const BLACK_KEY_WIDTH = 0.58;
/** Độ lệch tâm phím đen so với ranh giới hai phím trắng (theo đơn vị phím trắng) - chỉ để hiển thị cho giống đàn thật. */
const BLACK_KEY_SHIFT: Record<number, number> = { 1: -0.08, 3: 0.08, 6: -0.1, 8: 0, 10: 0.1 };

/**
 * Tạo bố cục phím từ lowMidi đến highMidi (bao gồm cả hai đầu).
 * Nếu lowMidi/highMidi rơi vào phím đen, dải được nới ra phím trắng kế bên.
 */
export function buildKeyboardLayout(lowMidi: number, highMidi: number): KeyboardLayout {
  if (lowMidi > highMidi) throw new Error(`lowMidi (${lowMidi}) > highMidi (${highMidi})`);
  let low = Math.max(PIANO_MIN_MIDI, lowMidi);
  let high = Math.min(PIANO_MAX_MIDI, highMidi);
  if (isBlackKey(low)) low -= 1;
  if (isBlackKey(high)) high += 1;

  const keys: KeyRect[] = [];
  let whiteIndex = 0;
  for (let midi = low; midi <= high; midi++) {
    if (isBlackKey(midi)) {
      const center = whiteIndex + BLACK_KEY_SHIFT[pitchClass(midi)];
      keys.push({ midi, black: true, x: center - BLACK_KEY_WIDTH / 2, width: BLACK_KEY_WIDTH });
    } else {
      keys.push({ midi, black: false, x: whiteIndex, width: 1 });
      whiteIndex += 1;
    }
  }
  return { lowMidi: low, highMidi: high, whiteKeyCount: whiteIndex, keys };
}

/** Tìm phím tại toạ độ x (đơn vị phím trắng) và y chuẩn hoá 0..1 (0 = mép trên). Phím đen chiếm ~62% chiều cao phía trên. */
export function hitTestKey(layout: KeyboardLayout, x: number, yNorm: number, blackKeyHeightRatio = 0.62): number | null {
  if (x < 0 || x >= layout.whiteKeyCount || yNorm < 0 || yNorm > 1) return null;
  if (yNorm <= blackKeyHeightRatio) {
    for (const k of layout.keys) {
      if (k.black && x >= k.x && x < k.x + k.width) return k.midi;
    }
  }
  for (const k of layout.keys) {
    if (!k.black && x >= k.x && x < k.x + k.width) return k.midi;
  }
  return null;
}

/**
 * Bố cục "làn đều nhau" cho nhạc cụ không phải piano (đàn tranh, đàn nguyệt): mỗi cao độ một làn rộng 1 đơn vị, không
 * có phím đen. Dùng chung cho nốt rơi, dải dây bên dưới và khung camera nên ba phần thẳng hàng với nhau.
 */
export function buildLaneLayout(midis: readonly number[]): KeyboardLayout {
  const sorted = [...new Set(midis)].sort((a, b) => a - b);
  if (sorted.length === 0) throw new Error("buildLaneLayout: cần ít nhất một cao độ");
  return {
    lowMidi: sorted[0],
    highMidi: sorted[sorted.length - 1],
    whiteKeyCount: sorted.length,
    keys: sorted.map((midi, i) => ({ midi, black: false, x: i, width: 1 })),
  };
}

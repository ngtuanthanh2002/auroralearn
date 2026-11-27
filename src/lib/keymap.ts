import { isBlackKey } from "./notes";

/**
 * Bàn phím máy tính → phím đàn (C3 = 48 đến C6 = 84).
 * Phím trắng: hàng Q rồi hàng A. Phím đen: hàng số, hoặc Shift + phím trắng.
 * Dùng `event.code` nên không phụ thuộc kiểu gõ (Telex/VNI, AZERTY…).
 */
const WHITE_CODES = [
  "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight",
  "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon",
] as const;
const WHITE_LABELS = ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";"];

const BLACK_CODES = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"] as const;
const BLACK_LABELS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="];

export const KEYMAP_LOW = 48;
export const KEYMAP_HIGH = 84;

const whiteMidis: number[] = [];
const blackMidis: number[] = [];
for (let m = KEYMAP_LOW; m <= KEYMAP_HIGH; m++) (isBlackKey(m) ? blackMidis : whiteMidis).push(m);

const codeToWhite = new Map<string, number>();
WHITE_CODES.forEach((c, i) => codeToWhite.set(c, whiteMidis[i]));
const codeToBlack = new Map<string, number>();
BLACK_CODES.forEach((c, i) => codeToBlack.set(c, blackMidis[i]));

const hintByMidi = new Map<number, string>();
whiteMidis.forEach((m, i) => hintByMidi.set(m, WHITE_LABELS[i]));
blackMidis.forEach((m, i) => {
  if (i < BLACK_LABELS.length) hintByMidi.set(m, BLACK_LABELS[i]);
  else {
    const leftWhite = whiteMidis.indexOf(m - 1);
    if (leftWhite >= 0) hintByMidi.set(m, `⇧${WHITE_LABELS[leftWhite]}`);
  }
});

export function midiFromKeyboard(code: string, shift: boolean): number | null {
  const white = codeToWhite.get(code);
  if (white !== undefined) {
    if (shift && isBlackKey(white + 1) && white + 1 <= KEYMAP_HIGH) return white + 1;
    return white;
  }
  const black = codeToBlack.get(code);
  return black ?? null;
}

export function keyHint(midi: number): string | null {
  return hintByMidi.get(midi) ?? null;
}

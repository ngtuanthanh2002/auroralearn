import { describe, expect, test } from "vitest";
import {
  buildKeyboardLayout,
  formatNoteLabel,
  frequencyToMidiFloat,
  hitTestKey,
  isBlackKey,
  letterName,
  midiToFrequency,
  solfegeName,
} from "./notes";

describe("tên nốt", () => {
  test("Đô giữa = MIDI 60 = C4", () => {
    expect(letterName(60)).toBe("C4");
    expect(solfegeName(60)).toBe("Đô");
    expect(formatNoteLabel(60, "both")).toBe("Đô · C4");
  });

  test("A0 và C8 là hai đầu đàn 88 phím", () => {
    expect(letterName(21)).toBe("A0");
    expect(letterName(108)).toBe("C8");
  });

  test("phím đen", () => {
    expect([60, 61, 62, 63, 64, 65, 66].map(isBlackKey)).toEqual([false, true, false, true, false, false, true]);
    expect(solfegeName(66)).toBe("Fa#");
  });

  test("tần số A4 = 440Hz, đảo ngược chính xác", () => {
    expect(midiToFrequency(69)).toBeCloseTo(440, 10);
    expect(frequencyToMidiFloat(261.6255653005986)).toBeCloseTo(60, 6);
  });
});

describe("bố cục bàn phím", () => {
  test("đàn 88 phím có 52 phím trắng, 36 phím đen", () => {
    const layout = buildKeyboardLayout(21, 108);
    expect(layout.keys).toHaveLength(88);
    expect(layout.whiteKeyCount).toBe(52);
    expect(layout.keys.filter((k) => k.black)).toHaveLength(36);
  });

  test("nới dải nếu đầu mút là phím đen", () => {
    const layout = buildKeyboardLayout(61, 63);
    expect(layout.lowMidi).toBe(60);
    expect(layout.highMidi).toBe(64);
  });

  test("hit test: phần trên ưu tiên phím đen, phần dưới là phím trắng", () => {
    const layout = buildKeyboardLayout(60, 71);
    const cSharp = layout.keys.find((k) => k.midi === 61)!;
    const cx = cSharp.x + cSharp.width / 2;
    expect(hitTestKey(layout, cx, 0.3)).toBe(61);
    expect(hitTestKey(layout, cx, 0.9)).toBe(cx < 1 ? 60 : 62);
    expect(hitTestKey(layout, 0.2, 0.9)).toBe(60);
    expect(hitTestKey(layout, -1, 0.5)).toBeNull();
  });
});

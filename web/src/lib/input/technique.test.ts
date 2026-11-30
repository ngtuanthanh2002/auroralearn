import { describe, expect, test } from "vitest";
import { classifyTechnique, TechniqueSegmenter, techniqueFeatures, type PitchFrame } from "./technique";

const FPS = 60;
const frames = (sec: number, f: (t: number) => number): PitchFrame[] =>
  Array.from({ length: Math.round(sec * FPS) }, (_, i) => ({ t: i / FPS, midi: f(i / FPS) }));

describe("nhận kỹ thuật từ đường cao độ", () => {
  test("gảy thường: cao độ đứng yên", () => {
    const f = techniqueFeatures(frames(0.6, () => 62));
    expect(Math.abs(f.bend)).toBeLessThan(0.05);
    expect(classifyTechnique(f)).toBe("thuong");
  });

  test("nhấn lên: Rê trượt lên Mi (+2 nửa cung)", () => {
    const f = techniqueFeatures(frames(0.6, (t) => 62 + 2 * Math.min(1, Math.max(0, (t - 0.15) / 0.2))));
    expect(f.bend).toBeGreaterThan(1.5);
    expect(classifyTechnique(f)).toBe("nhan-len");
  });

  test("nhấn xuống: nhấn trước rồi nhả, cao độ đi xuống", () => {
    const f = techniqueFeatures(frames(0.6, (t) => 64 - 2 * Math.min(1, Math.max(0, (t - 0.15) / 0.2))));
    expect(classifyTechnique(f)).toBe("nhan-xuong");
  });

  test("rung: dao động 5 Hz biên độ 0.3 nửa cung quanh một cao độ", () => {
    const f = techniqueFeatures(frames(0.8, (t) => 62 + 0.3 * Math.sin(2 * Math.PI * 5 * t)));
    expect(f.vibratoHz).toBeGreaterThan(3);
    expect(f.vibratoHz).toBeLessThan(7);
    expect(classifyTechnique(f)).toBe("rung");
  });
});

describe("tách nốt theo tiếng gảy", () => {
  test("nhấn trượt liên tục là MỘT nốt; gảy dây khác (cao độ nhảy) là nốt mới", () => {
    const seg = new TechniqueSegmenter();
    const out = [];
    // Nốt 1: Rê nhấn lên Mi trong 0.2 s (trượt ~0.17 nửa cung / khung)
    for (let i = 0; i < 36; i++) {
      const t = i / FPS;
      const r = seg.push({ t, midi: 62 + 2 * Math.min(1, Math.max(0, (t - 0.15) / 0.2)), db: -20 });
      if (r) out.push(r);
    }
    // Nốt 2: nhảy sang La (dây khác), âm lượng không tăng vọt
    for (let i = 36; i < 72; i++) {
      const r = seg.push({ t: i / FPS, midi: 69, db: -20 });
      if (r) out.push(r);
    }
    const last = seg.flush();
    if (last) out.push(last);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ technique: "nhan-len", midiStart: 62, midiEnd: 64 });
    expect(out[1]).toMatchObject({ technique: "thuong", midiStart: 69 });
  });
});

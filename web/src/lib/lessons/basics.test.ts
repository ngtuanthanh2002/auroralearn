import { describe, expect, test } from "vitest";
import { isBlackKey, solfegeName } from "@/lib/music/notes";
import { chordKeys, LESSON_IDS, LESSONS, ODE_TO_JOY_PHRASE, TRIADS } from "./basics";

describe("bài học cơ bản đúng nhạc lý", () => {
  test("tên nốt: Đô Rê Mi Fa Sol La Si Đô từ Đô giữa, toàn phím trắng", () => {
    const ex = LESSONS.find((l) => l.id === "ten-not")!.exercise!;
    if (ex.kind !== "sequence") throw new Error("sai loại");
    expect(ex.steps.map((s) => solfegeName(s.midi))).toEqual(["Đô", "Rê", "Mi", "Fa", "Sol", "La", "Si", "Đô"]);
    expect(ex.steps[0].midi).toBe(60);
    expect(ex.steps.every((s) => !isBlackKey(s.midi))).toBe(true);
  });

  test("Đô nằm ngay bên trái nhóm 2 phím đen: Đô# và Rê# là phím đen, Si (bên trái Đô) là phím trắng", () => {
    expect(isBlackKey(61) && isBlackKey(63)).toBe(true);
    expect(isBlackKey(59)).toBe(false);
  });

  test("hợp âm ba: trưởng = 4 + 3 nửa cung, thứ = 3 + 4 nửa cung; toàn phím trắng", () => {
    for (const c of TRIADS) {
      const [a, b, d] = c.right;
      expect([b - a, d - b]).toEqual(c.quality === "trưởng" ? [4, 3] : [3, 4]);
      expect(c.right.every((m) => !isBlackKey(m))).toBe(true);
    }
  });

  test("Sol trưởng (G) = Sol Si Rê; tay phải ngón 1-3-5, tay trái 5-3-1 thấp hơn một quãng tám", () => {
    const g = TRIADS.find((c) => c.id === "G")!;
    expect(g.right.map(solfegeName)).toEqual(["Sol", "Si", "Rê"]);
    expect(chordKeys(g, "right").map((k) => [k.midi, k.finger])).toEqual([[67, 1], [71, 3], [74, 5]]);
    expect(chordKeys(g, "left").map((k) => [k.midi, k.finger])).toEqual([[55, 5], [59, 3], [62, 1]]);
  });

  test("mọi phím của bài học nằm trong dải 3 quãng tám C3..C6 của bàn phím bài học", () => {
    const all = LESSONS.flatMap((l) => [
      ...l.show,
      ...l.steps.flatMap((s) => s.show ?? []),
      ...l.steps.flatMap((s) => (s.figure?.kind === "keyboard" ? s.figure.keys : [])),
      ...(l.exercise?.kind === "sequence" ? l.exercise.steps : l.exercise?.kind === "chord" ? l.exercise.keys : []),
      ...(l.chords ?? []).flatMap((c) => [...chordKeys(c, "right"), ...chordKeys(c, "left")]),
    ]);
    const midis = [
      ...all.map((k) => k.midi),
      ...LESSONS.flatMap((l) => l.quiz?.pool ?? []),
      ...LESSONS.flatMap((l) => l.steps.flatMap((s) => (s.figure?.kind === "staff" ? s.figure.notes.map((n) => n.midi) : []))),
    ];
    expect(midis.length).toBeGreaterThan(0);
    for (const m of midis) {
      expect(m).toBeGreaterThanOrEqual(48);
      expect(m).toBeLessThanOrEqual(84);
    }
  });

  test("bảy bài, mã bài duy nhất và hợp lệ với máy chủ (chữ thường, số, gạch nối)", () => {
    expect(LESSONS).toHaveLength(7);
    expect(new Set(LESSON_IDS).size).toBe(LESSONS.length);
    for (const id of LESSON_IDS) expect(id).toMatch(/^[a-z0-9-]{1,64}$/);
    // Mỗi bài đều có cách hoàn thành: bài tập hoặc hợp âm
    for (const l of LESSONS) expect(Boolean(l.exercise) || Boolean(l.chords)).toBe(true);
    // Mỗi bước đều có hình minh họa
    for (const l of LESSONS) for (const s of l.steps) expect(s.figure).toBeDefined();
  });

  test("Ode to Joy câu đầu: Mi Mi Fa Sol Sol Fa Mi Rê Đô Đô Rê Mi Mi Rê Rê, tay phải thế Đô (ngón = bậc)", () => {
    expect(ODE_TO_JOY_PHRASE.map((k) => solfegeName(k.midi)).join(" ")).toBe("Mi Mi Fa Sol Sol Fa Mi Rê Đô Đô Rê Mi Mi Rê Rê");
    for (const k of ODE_TO_JOY_PHRASE) {
      expect(k.hand).toBe("right");
      expect(k.finger).toBe([60, 62, 64, 65, 67].indexOf(k.midi) + 1);
    }
  });

  test("bài nhịp: hình trường độ mỗi ô nhịp đủ 4 phách (tròn 4, trắng 2, đen 1, móc 1/2)", () => {
    const lesson = LESSONS.find((l) => l.id === "nhip-truong-do")!;
    const fig = lesson.steps[1].figure;
    if (fig?.kind !== "staff") throw new Error("thiếu hình khuông nhạc");
    const beats: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5 };
    const total = fig.notes.reduce((acc, n) => acc + beats[n.type ?? "quarter"], 0);
    expect(total % 4).toBe(0);
    expect(lesson.exercise?.kind).toBe("rhythm");
  });
});

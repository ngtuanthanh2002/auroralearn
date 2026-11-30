import { describe, expect, test } from "vitest";
import { leftChordAssist } from "./chordAssist";
import { WaitModeController } from "./waitMode";
import type { ExpectedNote } from "./matcher";

// Nhóm đầu: tay trái hợp âm Đô (C3 E3 G3) + tay phải E4; nhóm sau: tay phải D4.
const notes: ExpectedNote[] = [
  { id: "l1", midi: 48, start: 0, duration: 1 },
  { id: "l2", midi: 52, start: 0, duration: 1 },
  { id: "l3", midi: 55, start: 0, duration: 1 },
  { id: "r1", midi: 64, start: 0, duration: 1 },
  { id: "r2", midi: 62, start: 1, duration: 1 },
];
const hands: Record<string, "left" | "right"> = { l1: "left", l2: "left", l3: "left", r1: "right", r2: "right" };
const handOf = (id: string) => hands[id];

describe("hợp âm một chạm (tay trái)", () => {
  test("nhấn một nốt tay trái thì trả về các nốt tay trái còn lại của nhóm", () => {
    const wm = new WaitModeController(notes);
    expect(leftChordAssist(wm.currentGroup, wm.pendingMidis, 52, handOf).sort()).toEqual([48, 55]);
  });

  test("nốt tay phải không được giúp; nốt không nằm trong nhóm cũng không", () => {
    const wm = new WaitModeController(notes);
    expect(leftChordAssist(wm.currentGroup, wm.pendingMidis, 64, handOf)).toEqual([]);
    expect(leftChordAssist(wm.currentGroup, wm.pendingMidis, 50, handOf)).toEqual([]);
  });

  test("nốt tay trái đã nhấn rồi thì không phát lại; nhấn đủ tay trái + tay phải thì nhóm xong", () => {
    const wm = new WaitModeController(notes);
    wm.noteOn(48);
    expect(leftChordAssist(wm.currentGroup, wm.pendingMidis, 52, handOf)).toEqual([55]);
    for (const m of [52, 55]) wm.noteOn(m);
    const last = wm.noteOn(64);
    expect(last).toMatchObject({ kind: "accepted", groupCompleted: true });
    expect(wm.pendingMidis).toEqual([62]);
  });
});

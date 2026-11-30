import { describe, expect, test } from "vitest";
import type { ExpectedNote } from "./matcher";
import { groupSimultaneous, WaitModeController } from "./waitMode";

const n = (id: string, midi: number, start: number): ExpectedNote => ({ id, midi, start, duration: 0.5 });

describe("groupSimultaneous", () => {
  test("gom hợp âm theo dung sai", () => {
    const groups = groupSimultaneous([n("g", 67, 1.02), n("c", 60, 1), n("e", 64, 1.01), n("d", 62, 2)]);
    expect(groups).toHaveLength(2);
    expect(groups[0].notes.map((x) => x.midi)).toEqual([60, 64, 67]);
    expect(groups[1].notes.map((x) => x.id)).toEqual(["d"]);
  });
});

describe("WaitModeController", () => {
  test("chờ đủ nốt hợp âm rồi mới sang nhóm tiếp", () => {
    const wm = new WaitModeController([n("c", 60, 1), n("e", 64, 1), n("d", 62, 2)]);
    expect(wm.noteOn(62)).toEqual({ kind: "wrong", midi: 62 });
    expect(wm.noteOn(60)).toMatchObject({ kind: "accepted", groupCompleted: false });
    expect(wm.index).toBe(0);
    expect(wm.noteOn(64)).toMatchObject({ kind: "accepted", groupCompleted: true });
    expect(wm.index).toBe(1);
    expect(wm.pendingMidis).toEqual([62]);
    wm.noteOn(62);
    expect(wm.finished).toBe(true);
    expect(wm.noteOn(60)).toEqual({ kind: "finished" });
  });

  test("seek", () => {
    const wm = new WaitModeController([n("a", 60, 1), n("b", 62, 2), n("c", 64, 3)]);
    wm.seek(2);
    expect(wm.pendingMidis).toEqual([62]);
  });
});

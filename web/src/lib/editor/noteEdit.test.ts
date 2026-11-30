import { describe, expect, test } from "vitest";
import type { SongNote } from "@/lib/song/types";
import { addNote, deleteNotes, gridStep, History, moveNotes, resizeNote, setNoteProps, snapTime } from "./noteEdit";

const G = { bpm: 120, subdivision: 4 }; // step = 0.125s
const n = (id: string, midi: number, start: number, duration = 0.5): SongNote => ({ id, midi, start, duration, velocity: 0.8, hand: "right" });

describe("lưới", () => {
  test("bước & snap", () => {
    expect(gridStep(G)).toBeCloseTo(0.125);
    expect(snapTime(0.3, G)).toBeCloseTo(0.25);
    expect(snapTime(0.33, G)).toBeCloseTo(0.375);
    expect(snapTime(-1, G)).toBe(0);
  });
});

describe("thao tác nốt", () => {
  test("thêm nốt: snap, id duy nhất, tự chọn tay theo cao độ, sắp xếp", () => {
    const base = [n("a", 60, 1)];
    const { notes, id } = addNote(base, { midi: 48, start: 0.51, duration: 0.2 }, G);
    expect(notes.map((x) => x.id)).toEqual([id, "a"]);
    const added = notes.find((x) => x.id === id)!;
    expect(added.start).toBeCloseTo(0.5);
    expect(added.duration).toBeCloseTo(0.25);
    expect(added.hand).toBe("left");
  });

  test("dời nhóm nốt giữ khoảng cách, không âm, kẹp phạm vi đàn", () => {
    const base = [n("a", 60, 0.25), n("b", 64, 0.75), n("c", 107, 1)];
    const moved = moveNotes(base, new Set(["a", "b", "c"]), -1, 3, G);
    const a = moved.find((x) => x.id === "a")!;
    const b = moved.find((x) => x.id === "b")!;
    const c = moved.find((x) => x.id === "c")!;
    expect(a.start).toBeCloseTo(0);
    expect(b.start - a.start).toBeCloseTo(0.5);
    expect(a.midi).toBe(63);
    expect(c.midi).toBe(108);
  });

  test("đổi độ dài tối thiểu 1 ô lưới", () => {
    const r = resizeNote([n("a", 60, 1)], "a", 0.9, G);
    expect(r[0].duration).toBeCloseTo(0.125);
    expect(resizeNote([n("a", 60, 1)], "a", 1.8, G)[0].duration).toBeCloseTo(0.75);
  });

  test("xóa & gán ngón/tay", () => {
    const base = [n("a", 60, 0), n("b", 62, 1)];
    expect(deleteNotes(base, new Set(["a"])).map((x) => x.id)).toEqual(["b"]);
    expect(setNoteProps(base, new Set(["b"]), { finger: 2, hand: "left" })[1]).toMatchObject({ finger: 2, hand: "left" });
  });
});

describe("History", () => {
  test("undo / redo / push xóa nhánh redo", () => {
    const h = new History(0, 3);
    h.push(1);
    h.push(2);
    expect(h.undo()).toBe(1);
    expect(h.redo()).toBe(2);
    h.undo();
    h.push(9);
    expect(h.canRedo).toBe(false);
    h.push(10);
    h.push(11);
    h.push(12);
    // giới hạn 3 bước quá khứ
    expect([h.undo(), h.undo(), h.undo(), h.undo()]).toEqual([11, 10, 9, 9]);
  });
});

import { afterEach, describe, expect, test, vi } from "vitest";
import { InputBus } from "./inputBus";
import type { NoteInputEvent } from "./types";

const on = (midi: number): NoteInputEvent => ({ type: "noteon", midi, velocity: 0.8, time: 1, source: "midi" });

describe("InputBus cô lập lỗi listener", () => {
  afterEach(() => vi.restoreAllMocks());

  test("listener đầu ném lỗi thì listener sau vẫn nhận nốt (hồi quy E2E MIDI giả)", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const bus = new InputBus();
    const received: number[] = [];
    bus.subscribe(() => {
      throw new Error("buffer is either not set or not loaded");
    });
    bus.subscribe((ev) => received.push(ev.midi));
    expect(() => bus.emit(on(60))).not.toThrow();
    expect(received).toEqual([60]);
  });

  test("releaseAll cũng không bị chặn bởi listener lỗi", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const bus = new InputBus();
    const offs: number[] = [];
    bus.subscribe((ev) => {
      if (ev.type === "noteoff") throw new Error("lỗi");
    });
    bus.subscribe((ev) => {
      if (ev.type === "noteoff") offs.push(ev.midi);
    });
    bus.emit(on(62));
    bus.releaseAll("midi");
    expect(offs).toEqual([62]);
  });
});

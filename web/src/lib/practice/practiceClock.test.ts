import { describe, expect, test } from "vitest";
import { PracticeClock } from "./practiceClock";

function fakeNow() {
  let t = 100;
  return { now: () => t, advance: (dt: number) => (t += dt) };
}

describe("PracticeClock", () => {
  test("play / pause / seek", () => {
    const f = fakeNow();
    const c = new PracticeClock(f.now);
    expect(c.songTime()).toBe(0);
    c.play();
    f.advance(2);
    expect(c.songTime()).toBeCloseTo(2);
    c.pause();
    f.advance(5);
    expect(c.songTime()).toBeCloseTo(2);
    c.seek(10);
    c.play();
    f.advance(1);
    expect(c.songTime()).toBeCloseTo(11);
  });

  test("đổi tốc độ giữ nguyên vị trí hiện tại", () => {
    const f = fakeNow();
    const c = new PracticeClock(f.now);
    c.play();
    f.advance(4);
    c.setTempo(0.5);
    expect(c.songTime()).toBeCloseTo(4);
    f.advance(4);
    expect(c.songTime()).toBeCloseTo(6);
  });

  test("chuyển thời điểm input sang thời gian bài có bù trễ", () => {
    const f = fakeNow();
    const c = new PracticeClock(f.now);
    c.latencyOffset = 0.05;
    c.play();
    f.advance(1);
    const wall = f.now();
    expect(c.toSongTime(wall)).toBeCloseTo(0.95);
  });

  test("lặp đoạn A–B", () => {
    const f = fakeNow();
    const c = new PracticeClock(f.now);
    c.setLoop({ start: 2, end: 4 });
    c.seek(2);
    c.play();
    f.advance(1.5);
    expect(c.tick()).toBe(false);
    f.advance(0.6);
    expect(c.tick()).toBe(true);
    expect(c.songTime()).toBeCloseTo(2);
    expect(() => c.setLoop({ start: 3, end: 3 })).toThrow();
  });
});

import { describe, expect, test } from "vitest";
import { buildKeyboardLayout } from "@/lib/music/notes";
import { attributeFinger, mapFingertips, normalizeHandedness } from "./fingerKeyMapper";
import { computeHomography } from "./homography";
import { FINGER_JOINTS, jointAngleDeg, type Landmark3 } from "./landmarks";
import { LandmarkSetFilter, PRESS_ONE_EURO } from "./oneEuroFilter";
import { PressDetector, type PressEvent } from "./pressDetector";

/** Bàn tay giả: MCP ở y = 0.5, đầu ngón ở y = 0.5 + offset[finger]. */
function makeHand(tipOffsets: Record<number, number>, xs: Record<number, number> = {}): Landmark3[] {
  const lm: Landmark3[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  for (const f of [1, 2, 3, 4, 5] as const) {
    const j = FINGER_JOINTS[f];
    const x = xs[f] ?? 0.3 + f * 0.05;
    lm[j.base] = { x, y: 0.5, z: 0 };
    lm[j.mid] = { x, y: 0.5 + (tipOffsets[f] ?? 0.05) / 2, z: 0 };
    lm[j.tip] = { x, y: 0.5 + (tipOffsets[f] ?? 0.05), z: 0 };
  }
  return lm;
}

describe("PressDetector", () => {
  test("phát hiện một cú nhấn ngón trỏ rồi nhả", () => {
    const d = new PressDetector();
    const fps = 60;
    const events: PressEvent[] = [];
    // 0.2s đứng yên, 0.1s đi xuống 0.05, 0.2s giữ, 0.1s nâng lên 0.05
    const traj: number[] = [];
    for (let i = 0; i < 12; i++) traj.push(0.05);
    for (let i = 1; i <= 6; i++) traj.push(0.05 + (0.05 * i) / 6);
    for (let i = 0; i < 12; i++) traj.push(0.1);
    for (let i = 1; i <= 6; i++) traj.push(0.1 - (0.05 * i) / 6);
    for (let i = 0; i < 6; i++) traj.push(0.05);

    traj.forEach((y, i) => events.push(...d.update("right", makeHand({ 2: y }), i / fps)));
    const idx = events.filter((e) => e.finger === 2);
    expect(idx.map((e) => e.type)).toEqual(["press", "release"]);
    expect(events.filter((e) => e.finger !== 2)).toHaveLength(0);
  });

  test("cú nhấn nhanh ở 16 khung hình/giây vẫn bắt được sau bộ lọc PRESS_ONE_EURO (hồi quy: lọc 1 Hz làm mất cú nhấn)", () => {
    const d = new PressDetector();
    const filter = new LandmarkSetFilter(21, PRESS_ONE_EURO);
    const fps = 16;
    const traj = [0.05, 0.05, 0.05, 0.05, 0.07, 0.09, 0.09, 0.09, 0.09, 0.09, 0.06, 0.05, 0.05];
    const events: PressEvent[] = [];
    traj.forEach((y, i) => {
      const t = i / fps;
      events.push(...d.update("right", filter.filter(makeHand({ 2: y }), t), t));
    });
    expect(events.filter((e) => e.finger === 2 && e.type === "press")).toHaveLength(1);
    expect(events.filter((e) => e.finger !== 2)).toHaveLength(0);
  });

  test("cả bàn tay di chuyển (MCP đi cùng) không bị tính là nhấn", () => {
    const d = new PressDetector();
    const events: PressEvent[] = [];
    for (let i = 0; i < 40; i++) {
      const shift = i * 0.01;
      const hand = makeHand({}).map((p) => ({ ...p, y: p.y + shift }));
      events.push(...d.update("left", hand, i / 60));
    }
    expect(events).toHaveLength(0);
  });

  test("mất tay → nhả ngón đang nhấn", () => {
    const d = new PressDetector();
    const ys = [0.05, 0.05, 0.065, 0.08, 0.095, 0.1, 0.1, 0.1];
    ys.forEach((y, i) => d.update("right", makeHand({ 3: y }), i / 60));
    const rel = d.lostHand("right", 1);
    expect(rel.map((e) => [e.type, e.finger])).toEqual([["release", 3]]);
  });
});

describe("fingerKeyMapper", () => {
  const layout = buildKeyboardLayout(60, 71); // 7 phím trắng
  // Vùng bàn phím trong ảnh: x 0.1..0.8, y 0.4..0.8 (không phối cảnh để dễ kiểm tra)
  const H = computeHomography(
    [
      { x: 0.1, y: 0.4 },
      { x: 0.8, y: 0.4 },
      { x: 0.8, y: 0.8 },
      { x: 0.1, y: 0.8 },
    ],
    [
      { x: 0, y: 0 },
      { x: 7, y: 0 },
      { x: 7, y: 1 },
      { x: 0, y: 1 },
    ],
  );

  test("đầu ngón ở phần dưới phím trắng đầu tiên → C4", () => {
    const hand = makeHand({}, { 2: 0.15 });
    hand[FINGER_JOINTS[2].tip] = { x: 0.15, y: 0.75, z: 0 };
    const tips = mapFingertips([{ hand: "right", score: 1, landmarks: hand }], H, layout);
    expect(tips.find((t) => t.finger === 2)?.midi).toBe(60);
  });

  test("gán ngón cho nốt MIDI nhấn trên đàn thật", () => {
    // Các ngón đặt cách nhau 1 phím trắng (0.1 đơn vị ảnh); ngón giữa ở tâm phím trắng thứ 3 = E4.
    const hand = makeHand({}, { 1: 0.15, 2: 0.25, 3: 0.35, 4: 0.45, 5: 0.55 });
    for (const f of [1, 2, 3, 4, 5] as const) {
      const x = 0.05 + f * 0.1;
      hand[FINGER_JOINTS[f].tip] = { x, y: 0.7, z: 0 };
    }
    const tips = mapFingertips([{ hand: "right", score: 1, landmarks: hand }], H, layout);
    expect(attributeFinger(64, tips, layout)?.finger).toBe(3);
  });

  test("nhãn tay khi lật gương", () => {
    expect(normalizeHandedness("Left", false)).toBe("left");
    expect(normalizeHandedness("Left", true)).toBe("right");
  });

  test("góc khớp", () => {
    expect(jointAngleDeg({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 })).toBeCloseTo(180);
    expect(jointAngleDeg({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 })).toBeCloseTo(90);
  });
});

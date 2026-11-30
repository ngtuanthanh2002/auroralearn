import { describe, expect, test } from "vitest";
import { DEFAULT_AIR_FRAME, EDGE, frameRect, hitFrame, isAxisAligned, MIN_HEIGHT, moveFrame, moveLine } from "./airFrame";

describe("khung vàng kéo được (airFrame)", () => {
  test("mặc định thấp hơn bản cũ: vạch ở 60% (cũ 50%), đáy 95% (cũ 85%), ngang gần hết khung hình", () => {
    const r = frameRect(DEFAULT_AIR_FRAME);
    expect(r.top).toBe(0.6);
    expect(r.bottom).toBe(0.95);
    expect(r.left).toBeLessThanOrEqual(0.05);
    expect(r.right).toBeGreaterThanOrEqual(0.95);
    expect(isAxisAligned(DEFAULT_AIR_FRAME)).toBe(true);
  });

  test("cầm vào vạch khi con trỏ cách vạch dưới 0,06; cầm vào khung khi ở trong; ngoài thì không", () => {
    expect(hitFrame(DEFAULT_AIR_FRAME, { x: 0.5, y: 0.6 })).toBe("line");
    expect(hitFrame(DEFAULT_AIR_FRAME, { x: 0.5, y: 0.55 })).toBe("line");
    expect(hitFrame(DEFAULT_AIR_FRAME, { x: 0.5, y: 0.8 })).toBe("move");
    expect(hitFrame(DEFAULT_AIR_FRAME, { x: 0.5, y: 0.3 })).toBeNull();
    expect(hitFrame(DEFAULT_AIR_FRAME, { x: 0.5, y: 0.97 })).toBeNull();
  });

  test("dời vạch: giữ đáy, không lên quá mép và không thấp hơn đáy trừ chiều cao tối thiểu", () => {
    expect(frameRect(moveLine(DEFAULT_AIR_FRAME, 0.3))).toMatchObject({ top: 0.3, bottom: 0.95 });
    expect(frameRect(moveLine(DEFAULT_AIR_FRAME, -1)).top).toBe(EDGE);
    expect(frameRect(moveLine(DEFAULT_AIR_FRAME, 0.99)).top).toBeCloseTo(0.95 - MIN_HEIGHT, 9);
  });

  test("dời cả khung: giữ kích thước, kẹp trong khung hình", () => {
    const moved = frameRect(moveFrame(DEFAULT_AIR_FRAME, 0, -0.3));
    expect(moved.top).toBeCloseTo(0.3, 9);
    expect(moved.bottom).toBeCloseTo(0.65, 9);
    expect(moved.left).toBe(0.04);
    const clamped = frameRect(moveFrame(DEFAULT_AIR_FRAME, 0.5, 0.5));
    expect(clamped.right).toBeCloseTo(1 - EDGE, 9);
    expect(clamped.bottom).toBeCloseTo(1 - EDGE, 9);
    expect(clamped.bottom - clamped.top).toBeCloseTo(0.35, 9);
  });

  test("khung hiệu chỉnh 4 góc tự do (méo) không được coi là chữ nhật thẳng", () => {
    expect(isAxisAligned([{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.52 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }])).toBe(false);
  });
});

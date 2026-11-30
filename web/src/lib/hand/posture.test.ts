import { describe, expect, test } from "vitest";
import { LM, type Landmark3 } from "./landmarks";
import { compareFingering, pipAngles, PostureMonitor, summarizePosture, type PostureIssue } from "./posture";

/** Bàn tay giả với ngón 2–5 thẳng hoặc cong 90° tại PIP (toạ độ đã ở không gian vuông, aspect = 1). */
function hand(curled: boolean): Landmark3[] {
  const lm: Landmark3[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  const chains = [
    [LM.INDEX_MCP, LM.INDEX_PIP, LM.INDEX_DIP, LM.INDEX_TIP],
    [LM.MIDDLE_MCP, LM.MIDDLE_PIP, LM.MIDDLE_DIP, LM.MIDDLE_TIP],
    [LM.RING_MCP, LM.RING_PIP, LM.RING_DIP, LM.RING_TIP],
    [LM.PINKY_MCP, LM.PINKY_PIP, LM.PINKY_DIP, LM.PINKY_TIP],
  ];
  chains.forEach(([mcp, pip, dip, tip], i) => {
    const x = 0.3 + i * 0.05;
    lm[mcp] = { x, y: 0.5, z: 0 };
    lm[pip] = { x, y: 0.4, z: 0 };
    lm[dip] = curled ? { x: x + 0.1, y: 0.4, z: 0 } : { x, y: 0.3, z: 0 };
    lm[tip] = curled ? { x: x + 0.15, y: 0.4, z: 0 } : { x, y: 0.25, z: 0 };
  });
  return lm;
}

describe("pipAngles", () => {
  test("thẳng ≈ 180°, cong ≈ 90°", () => {
    expect(pipAngles(hand(false), 1)[3]).toBeCloseTo(180, 5);
    expect(pipAngles(hand(true), 1)[3]).toBeCloseTo(90, 5);
  });

  test("tỉ lệ khung hình ảnh hưởng góc đo - phải hiệu chỉnh", () => {
    // Điểm lệch chéo 45° trong không gian thật 16:9 bị méo nếu không nhân aspect.
    const lm = hand(false);
    lm[LM.INDEX_DIP] = { x: 0.3 + 0.1 / (16 / 9), y: 0.3, z: 0 };
    const corrected = pipAngles(lm, 16 / 9)[2];
    expect(corrected).toBeCloseTo(135, 3);
  });
});

describe("PostureMonitor", () => {
  test("chỉ báo lỗi ngón duỗi thẳng sau khi đủ cửa sổ biểu quyết", () => {
    const m = new PostureMonitor({ flatFingerAngle: 165, windowFrames: 5, minViolationRatio: 0.6 });
    for (let i = 0; i < 4; i++) expect(m.update("right", hand(false), 1)).toHaveLength(0);
    expect(m.update("right", hand(false), 1).map((x) => x.finger)).toEqual([2, 3, 4, 5]);
    const m2 = new PostureMonitor({ flatFingerAngle: 165, windowFrames: 5, minViolationRatio: 0.6 });
    for (let i = 0; i < 10; i++) expect(m2.update("left", hand(true), 1)).toHaveLength(0);
  });
});

describe("compareFingering", () => {
  test("đếm khớp và các cặp sai phổ biến", () => {
    const s = compareFingering([
      { suggestedFinger: 1, detectedFinger: 1 },
      { suggestedFinger: 3, detectedFinger: 2 },
      { suggestedFinger: 3, detectedFinger: 2 },
      { suggestedFinger: 4, detectedFinger: null },
    ]);
    expect(s).toEqual({ compared: 3, matched: 1, topMismatches: [{ suggested: 3, detected: 2, count: 2 }] });
  });
});

describe("summarizePosture", () => {
  const issue = (hand: "left" | "right", finger: 2 | 3 | 4 | 5): PostureIssue => ({ hand, finger, kind: "flat-finger", message: "" });
  test("gộp mỗi tay thành một dòng, ngón xếp tăng dần, tay trái trước", () => {
    const out = summarizePosture([issue("right", 3), issue("left", 5), issue("left", 4), issue("left", 4)]);
    expect(out.map((o) => o.hand)).toEqual(["left", "right"]);
    expect(out[0].message).toBe("Tay trái: ngón 4, 5 đang duỗi thẳng, hãy giữ các ngón cong tự nhiên.");
    expect(out[1].message).toContain("Tay phải: ngón 3 ");
  });
  test("không có lỗi thì không có dòng nào", () => {
    expect(summarizePosture([])).toEqual([]);
  });
});

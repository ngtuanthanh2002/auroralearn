import { describe, expect, test } from "vitest";
import { resolveHandLabels, SingleHandLabelStabilizer } from "./fingerKeyMapper";
import { applyHomography, computeHomography, invertHomography } from "./homography";

describe("resolveHandLabels", () => {
  test("hai tay: gán theo vị trí cổ tay trên ảnh gốc (tay phải người chơi ở bên trái ảnh)", () => {
    expect(resolveHandLabels([0.3, 0.7], ["Left", "Left"], false)).toEqual(["right", "left"]);
    expect(resolveHandLabels([0.8, 0.2], ["Right", "Right"], false)).toEqual(["left", "right"]);
  });

  test("hai tay quá sát nhau hoặc một tay: dùng nhãn model", () => {
    expect(resolveHandLabels([0.5, 0.51], ["Left", "Right"], false)).toEqual(["left", "right"]);
    expect(resolveHandLabels([0.4], ["Right"], false)).toEqual(["right"]);
  });

  test("swap đảo kết quả", () => {
    expect(resolveHandLabels([0.3, 0.7], ["Left", "Left"], true)).toEqual(["left", "right"]);
    expect(resolveHandLabels([0.4], ["Right"], true)).toEqual(["left"]);
  });
});
import { OneEuroFilter } from "./oneEuroFilter";

describe("homography", () => {
  const src = [
    { x: 100, y: 200 },
    { x: 500, y: 180 },
    { x: 560, y: 400 },
    { x: 60, y: 420 },
  ];
  const dst = [
    { x: 0, y: 0 },
    { x: 52, y: 0 },
    { x: 52, y: 1 },
    { x: 0, y: 1 },
  ];

  test("ánh xạ đúng 4 góc", () => {
    const H = computeHomography(src, dst);
    for (let i = 0; i < 4; i++) {
      const p = applyHomography(H, src[i]);
      expect(p.x).toBeCloseTo(dst[i].x, 8);
      expect(p.y).toBeCloseTo(dst[i].y, 8);
    }
  });

  test("nghịch đảo trả về điểm gốc", () => {
    const H = computeHomography(src, dst);
    const Hinv = invertHomography(H);
    const q = applyHomography(Hinv, applyHomography(H, { x: 300, y: 300 }));
    expect(q.x).toBeCloseTo(300, 6);
    expect(q.y).toBeCloseTo(300, 6);
  });

  test("báo lỗi khi 3 điểm thẳng hàng", () => {
    const bad = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 0, y: 5 },
    ];
    expect(() => computeHomography(bad, dst)).toThrow();
  });
});

describe("OneEuroFilter", () => {
  test("tín hiệu hằng giữ nguyên", () => {
    const f = new OneEuroFilter();
    let out = 0;
    for (let i = 0; i < 30; i++) out = f.filter(5, i / 30);
    expect(out).toBeCloseTo(5, 10);
  });

  test("giảm biên độ nhiễu", () => {
    const f = new OneEuroFilter({ minCutoff: 1, beta: 0, dCutoff: 1 });
    const outs: number[] = [];
    for (let i = 0; i < 300; i++) outs.push(f.filter(i % 2 === 0 ? 1 : -1, i / 60));
    const tail = outs.slice(200);
    const amp = Math.max(...tail) - Math.min(...tail);
    expect(amp).toBeLessThan(0.5);
  });
});

describe("SingleHandLabelStabilizer", () => {
  test("một tay: nhãn lật một vài khung thì giữ nguyên, lật liên tục thì mới đổi", () => {
    const s = new SingleHandLabelStabilizer(3);
    expect(s.stabilize(["right"])).toEqual(["right"]);
    expect(s.stabilize(["left"])).toEqual(["right"]); // nhiễu 1 khung
    expect(s.stabilize(["right"])).toEqual(["right"]);
    expect(s.stabilize(["left"])).toEqual(["right"]);
    expect(s.stabilize(["left"])).toEqual(["right"]);
    expect(s.stabilize(["left"])).toEqual(["left"]); // 3 khung liên tiếp -> đổi thật
    expect(s.stabilize(["left"])).toEqual(["left"]);
  });

  test("hai tay còn một: tay ở lại giữ nhãn của cổ tay gần nhất, không theo thứ tự MediaPipe trả về", () => {
    for (const [pair, xs] of [
      [["right", "left"], [0.3, 0.7]],
      [["left", "right"], [0.7, 0.3]],
    ] as const) {
      const s = new SingleHandLabelStabilizer(3);
      s.stabilize(pair, xs);
      // Tay phải (x 0.3) ở lại, model lại gán nhầm nhãn "left": vẫn phải là "right".
      expect(s.stabilize(["left"], [0.31])).toEqual(["right"]);
      expect(s.stabilize(["left"], [0.32])).toEqual(["right"]);
    }
    const s = new SingleHandLabelStabilizer(3);
    s.stabilize(["right", "left"], [0.3, 0.7]);
    expect(s.stabilize(["right"], [0.69])).toEqual(["left"]); // tay trái ở lại
  });

  test("không có vị trí cổ tay thì một tay dùng nhãn model như trước", () => {
    const s = new SingleHandLabelStabilizer(3);
    s.stabilize(["right", "left"]);
    expect(s.stabilize(["left"])).toEqual(["left"]);
  });

  test("hai tay giữ nguyên nhãn tính theo vị trí cổ tay", () => {
    const s = new SingleHandLabelStabilizer(3);
    expect(s.stabilize(["right", "left"])).toEqual(["right", "left"]);
    expect(s.stabilize(["left", "right"])).toEqual(["left", "right"]);
  });

  test("mất tay rồi thấy lại thì nhận nhãn mới ngay", () => {
    const s = new SingleHandLabelStabilizer(3);
    s.stabilize(["right"]);
    expect(s.stabilize([])).toEqual([]);
    expect(s.stabilize(["left"])).toEqual(["left"]);
  });
});

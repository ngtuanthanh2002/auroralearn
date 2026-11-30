import { describe, expect, test } from "vitest";
import { buildKeyboardLayout, buildLaneLayout } from "@/lib/music/notes";
import { airWhiteRange, buildAirLayout, hasBlackKeys, narrowestTarget } from "./airLayout";
import { keyUnderX } from "./zonePress";

const threeOct = buildKeyboardLayout(48, 84); // C3..C6 của trang /play

describe("bố cục phím chế độ Trên không", () => {
  test("bàn phím đủ: Sol và La chỉ còn 0,52 bề ngang phím trắng (phần còn lại là phím đen)", () => {
    // Sol 4 (67) nằm ở phím trắng thứ 4 của quãng tám C4 (60): C D E F [G]
    const oct = buildKeyboardLayout(60, 71);
    const g = oct.keys.find((k) => k.midi === 67)!;
    let white = 0;
    for (let i = 0; i < 1000; i++) if (keyUnderX(oct, g.x + (i + 0.5) / 1000) === 67) white++;
    expect(white / 1000).toBeCloseTo(0.52, 2);
    expect(narrowestTarget(threeOct) * threeOct.whiteKeyCount).toBeCloseTo(0.52, 5);
  });

  test("chỉ phím trắng: mỗi phím trọn bề ngang, rộng gấp 1/0,52 lần chỗ hẹp nhất của bàn phím đủ", () => {
    const white = buildAirLayout(threeOct, "white");
    expect(hasBlackKeys(white)).toBe(false);
    expect(white.keys.map((k) => k.midi)).toEqual(threeOct.keys.filter((k) => !k.black).map((k) => k.midi));
    expect(narrowestTarget(white) / narrowestTarget(threeOct)).toBeCloseTo(1 / 0.52, 5);
  });

  test("nốt trong bài: một làn cho mỗi cao độ, kể cả nốt thăng", () => {
    const air = buildAirLayout(threeOct, "song", [67, 60, 64, 66, 60]);
    expect(air.keys.map((k) => k.midi)).toEqual([60, 64, 66, 67]);
    expect(keyUnderX(air, 2.5)).toBe(66);
    expect(narrowestTarget(air)).toBeCloseTo(1 / 4, 5);
  });

  test("không có nốt bài thì lui về phím trắng; bố cục làn của đàn dân tộc giữ nguyên", () => {
    expect(buildAirLayout(threeOct, "song", [])).toEqual(buildAirLayout(threeOct, "white"));
    const lanes = buildLaneLayout([55, 57, 60]);
    expect(buildAirLayout(lanes, "song", [60])).toBe(lanes);
    expect(buildAirLayout(threeOct, "full")).toBe(threeOct);
  });

  test("phím trắng có nốt bài: chỉ các quãng tám chứa nốt bài, ít nhất một quãng tám (khách 2026-11-22: phím vừa ngón)", () => {
    // Hợp âm Đô trưởng C4 E4 G4 -> đúng một quãng tám C4..C5 = 8 phím trắng
    expect(airWhiteRange(threeOct, [60, 64, 67])).toEqual({ low: 60, high: 72 });
    expect(buildAirLayout(threeOct, "white", [60, 64, 67]).keys.map((k) => k.midi)).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
    // Nốt cao nhất là Đô thì không kéo thêm một quãng tám nữa
    expect(airWhiteRange(threeOct, [60, 72])).toEqual({ low: 60, high: 72 });
    // Bài trải hai quãng tám
    expect(airWhiteRange(threeOct, [55, 74])).toEqual({ low: 48, high: 84 });
    // Cắt theo bàn phím gốc
    expect(airWhiteRange(buildKeyboardLayout(60, 72), [48, 90])).toEqual({ low: 60, high: 72 });
    // Không có nốt bài: toàn bộ phím trắng như cũ
    expect(buildAirLayout(threeOct, "white", []).keys.length).toBe(22);
  });
});

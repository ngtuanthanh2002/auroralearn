import { describe, expect, test } from "vitest";
import {
  allPositions,
  bendSource,
  bestTuning,
  buildLanes,
  buildPentatonicTuning,
  DAN_NGUYET,
  DAN_TRANH,
  DAN_TRANH_STRING_COUNTS,
  danTranhTunings,
  findPosition,
  pitchRange,
  playableRatio,
} from "./vietnamese";
import { buildLaneLayout, hitTestKey } from "@/lib/music/notes";

const tranhBac = DAN_TRANH.tunings[0];
const nguyetBac = DAN_NGUYET.tunings[0];

/** Cao độ dây cuối khi lên dây Hò = Sol 3 với `count` dây. */
function periodHigh(count: number): number {
  const steps = [0, 2, 5, 7, 9];
  const i = count - 1;
  return 55 + 12 * Math.floor(i / 5) + steps[i % 5];
}

describe("Đàn tranh", () => {
  test("Hò Xự Xang Xê Cống quy miền Nam = Sol 3, La 3, Đô 4, Rê 4, Mi 4", () => {
    expect(tranhBac.openMidi.slice(0, 5)).toEqual([55, 57, 60, 62, 64]);
    // Dây thứ 6 lặp lại quãng tám trên của dây 1
    expect(tranhBac.openMidi[5]).toBe(67);
  });

  test("mặc định 17 dây (bản chuẩn hiện nay), vẫn dựng được bản 16 dây", () => {
    expect(DAN_TRANH_STRING_COUNTS[0]).toBe(17);
    expect(DAN_TRANH.stringCount).toBe(17);
    expect(DAN_TRANH.tunings[0].openMidi).toHaveLength(17);
    expect(danTranhTunings(16)[0].openMidi).toHaveLength(16);
  });

  test("cách quy miền Bắc là Đô Rê Fa Sol La", () => {
    const bac = danTranhTunings(17).find((t) => t.id === "do")!;
    expect(bac.openMidi.slice(0, 5)).toEqual([48, 50, 53, 55, 57]);
  });

  test("thang ngũ cung lặp đúng quãng tám", () => {
    const t = buildPentatonicTuning(60, 11);
    expect(t).toEqual([60, 62, 65, 67, 69, 72, 74, 77, 79, 81, 84]);
  });

  test("tìm dây cho nốt có trong thang, và dây gần nhất cho nốt ngoài thang", () => {
    const dung = findPosition(DAN_TRANH, tranhBac, 60);
    expect(dung).toEqual({ string: 2, fret: 0, midi: 60, detune: 0 });

    // Si 3 (59) không có trong thang Sol Bắc -> dây gần nhất là Đô 4 (60), lệch 1 nửa cung
    const gan = findPosition(DAN_TRANH, tranhBac, 59);
    expect(gan?.midi).toBe(60);
    expect(gan?.detune).toBe(1);
  });

  test("tầm âm và tỉ lệ nốt chơi được", () => {
    // 17 dây: dây cao nhất là bậc thứ 17 của thang ngũ cung tính từ Sol 3
    expect(pitchRange(DAN_TRANH, tranhBac)).toEqual({ low: 55, high: periodHigh(17) });
    expect(playableRatio(DAN_TRANH, tranhBac, [55, 57, 60])).toBe(1);
    // Hai nốt ngoài thang trong 4 nốt
    expect(playableRatio(DAN_TRANH, tranhBac, [60, 61, 62, 63])).toBe(0.5);
  });
});

describe("Đàn nguyệt", () => {
  test("các kiểu lên dây khớp quãng trong tài liệu đã tra", () => {
    const quang = (id: string) => {
      const t = DAN_NGUYET.tunings.find((x) => x.id === id)!;
      return t.openMidi[1] - t.openMidi[0];
    };
    expect(quang("bac")).toBe(7); // dây Bắc: quãng 5 đúng
    expect(quang("oan")).toBe(8); // dây Oán: quãng 6 đúng (vietthuong.edu.vn)
    expect(quang("oan-q4")).toBe(5); // biến thể quãng 4 (quangmungmusic.vn)
    expect(quang("to-lan")).toBe(10); // dây Tố Lan: quãng 7 thứ
  });

  test("dây buông và phím bấm cho ra đúng cao độ", () => {
    expect(findPosition(DAN_NGUYET, nguyetBac, 53)).toEqual({ string: 0, fret: 0, midi: 53, detune: 0 });
    // Sol 3 (55) = dây trầm Fa 3 + 2 nửa cung = phím thứ nhất
    expect(findPosition(DAN_NGUYET, nguyetBac, 55)).toEqual({ string: 0, fret: 1, midi: 55, detune: 0 });
    // Đô 4 chơi được cả ở dây trầm (phím 7 nửa cung) lẫn dây cao buông
    const cach = allPositions(DAN_NGUYET, nguyetBac, 60);
    expect(cach).toHaveLength(2);
    expect(cach.map((p) => p.string)).toEqual([0, 1]);
  });

  test("nốt ngoài thang trả về vị trí gần nhất kèm độ lệch", () => {
    const p = findPosition(DAN_NGUYET, nguyetBac, 61); // Đô thăng 4
    expect(p?.detune).not.toBe(0);
    expect(Math.abs(p!.detune)).toBeLessThanOrEqual(1);
  });

  test("tầm âm gồm cả phím cao nhất", () => {
    expect(pitchRange(DAN_NGUYET, nguyetBac)).toEqual({ low: 53, high: 84 });
  });
});

// Phản hồi khách 19.09.26: bài Ode to Joy trên đàn nguyệt dây Bắc "bảo đánh Mi nhưng không thấy Mi đâu".
describe("làn và nốt nhấn", () => {
  const ODE = [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62]; // Mi Mi Fa Sol Sol Fa Mi Rê Đô Đô Rê Mi Mi Rê Rê
  const bac = DAN_NGUYET.tunings.find((t) => t.id === "bac")!;
  const oan = DAN_NGUYET.tunings.find((t) => t.id === "oan")!;

  test("dây Bắc không có Mi 4: Mi là làn nhấn từ Rê 4 lên 2 nửa cung", () => {
    const lanes = buildLanes(DAN_NGUYET, bac, ODE);
    const mi = lanes.find((l) => l.midi === 64)!;
    expect(mi.kind).toBe("bend");
    expect(mi.source).toMatchObject({ midi: 62, bend: 2 });
    // Các nốt còn lại của bài có sẵn trên dây/phím
    for (const m of [60, 62, 65, 67]) expect(lanes.find((l) => l.midi === m)?.kind).toBe("string");
    // Làn xếp theo cao độ tăng dần, không trùng
    const midis = lanes.map((l) => l.midi);
    expect(midis).toEqual([...new Set(midis)].sort((a, b) => a - b));
  });

  test("gợi ý cách lên dây chơi đủ nốt của bài: dây Oán có đủ Đô Rê Mi Fa Sol", () => {
    const best = bestTuning(DAN_NGUYET, DAN_NGUYET.tunings, ODE)!;
    expect(best.tuning.id).toBe(oan.id);
    expect(best.ratio).toBe(1);
    expect(playableRatio(DAN_NGUYET, bac, ODE)).toBeLessThan(1);
  });

  test("đàn tranh Hò = Sol không có Fa: Fa 4 nhấn từ Mi 4 lên 1 nửa cung", () => {
    const sol = danTranhTunings(17).find((t) => t.id === "sol")!;
    const fa = buildLanes(DAN_TRANH, sol, ODE).find((l) => l.midi === 65)!;
    expect(fa).toMatchObject({ kind: "bend", source: { midi: 64, bend: 1 } });
  });

  test("nốt thấp hơn dây trầm nhất là ngoài tầm", () => {
    const lanes = buildLanes(DAN_NGUYET, bac, [40]);
    expect(lanes[0]).toMatchObject({ midi: 40, kind: "out", source: null });
  });

  test("bendSource chọn dây/phím THẤP hơn gần nhất (nhấn chỉ nâng cao độ)", () => {
    expect(bendSource(DAN_NGUYET, bac, 64)).toMatchObject({ midi: 62, bend: 2 });
    expect(bendSource(DAN_NGUYET, bac, 62)).toMatchObject({ midi: 62, bend: 0 });
  });
});

describe("buildLaneLayout", () => {
  test("mỗi cao độ một làn đều nhau, không phím đen, bỏ trùng", () => {
    const l = buildLaneLayout([67, 60, 64, 60]);
    expect(l.whiteKeyCount).toBe(3);
    expect(l.keys).toEqual([
      { midi: 60, black: false, x: 0, width: 1 },
      { midi: 64, black: false, x: 1, width: 1 },
      { midi: 67, black: false, x: 2, width: 1 },
    ]);
    expect(hitTestKey(l, 1.5, 0)).toBe(64);
  });
});

describe("điệu lên dây đàn tranh và giới hạn nhấn (nguồn: dotchuoinon.com)", () => {
  test("Nam Ai, Xuân = Sol Si giáng Đô Rê Fa; Đảo = Sol La Đô Rê Fa (từ Sol 3)", () => {
    const t = danTranhTunings(17);
    expect(t.find((x) => x.id === "nam-xuan")!.openMidi.slice(0, 6)).toEqual([55, 58, 60, 62, 65, 67]);
    expect(t.find((x) => x.id === "dao")!.openMidi.slice(0, 6)).toEqual([55, 57, 60, 62, 65, 67]);
    expect(t.find((x) => x.id === "sol")!.openMidi.slice(0, 6)).toEqual([55, 57, 60, 62, 64, 67]);
  });

  test("nhấn tối đa 1.5 cung (3 nửa cung): xa hơn thì không chơi được", () => {
    const wide = { id: "x", name: "x", note: "", openMidi: [60, 67] }; // Đô, Sol: cách 7 nửa cung
    expect(bendSource(DAN_TRANH, wide, 63)).toMatchObject({ midi: 60, bend: 3 });
    expect(bendSource(DAN_TRANH, wide, 64)).toBeNull();
    expect(buildLanes(DAN_TRANH, wide, [64]).find((l) => l.midi === 64)?.kind).toBe("out");
  });
});

import { describe, expect, test } from "vitest";
import { buildKeyboardLayout } from "@/lib/music/notes";
import type { Finger, Hand } from "@/lib/song/types";
import type { FingertipOnKeyboard } from "./fingerKeyMapper";
import { DEFAULT_ZONE_PRESS, keyUnderX, THUMB_OFFSET_MAX, thumbOffsetFromSamples, ZonePressDetector, type ZonePressUpdateOptions } from "./zonePress";

const layout = buildKeyboardLayout(60, 71); // C4..B4, 7 phím trắng

function tip(x: number, y: number, finger: Finger = 2, hand: Hand = "right"): FingertipOnKeyboard {
  return { hand, finger, image: { x: 0, y: 0 }, plane: { x, y }, midi: null };
}

const summary = (evs: { type: string; midi: number }[]) => evs.map((e) => `${e.type}:${e.midi}`);

/** Camera 30 khung hình/giây: mỗi lần gọi `update` là một khung. */
const FRAME = 1 / 30;

/** Bọc detector để không phải tự đếm thời gian trong từng test. */
function detector(fingers?: ReadonlySet<Finger>) {
  const d = new ZonePressDetector();
  let t = 0;
  return {
    d,
    /** Một khung hình: trả về các sự kiện nhấn/nhả. */
    step(tips: FingertipOnKeyboard[]) {
      t += FRAME;
      return d.update(tips, layout, { time: t, fingers });
    },
    /** Nhiều khung hình giống nhau (chờ cho qua thời gian tối thiểu). */
    hold(tips: FingertipOnKeyboard[], frames: number) {
      const out: { type: string; midi: number }[] = [];
      for (let i = 0; i < frames; i++) out.push(...this.step(tips));
      return out;
    },
  };
}

describe("ZonePressDetector (nhấn bằng vạch)", () => {
  test("đi xuống qua vạch vào phím trắng thì nhấn, nhấc lên quá vạch thì nhả", () => {
    const c = detector();
    expect(c.step([tip(0.3, -0.2)])).toEqual([]);
    expect(c.step([tip(0.3, 0.02)])).toEqual([]); // chưa vào đủ sâu
    expect(summary(c.step([tip(0.3, 0.8)]))).toEqual(["press:60"]);
    expect(c.hold([tip(0.3, 0.9)], 4)).toEqual([]);
    expect(c.step([tip(0.3, -0.01)])).toEqual([]); // trong vùng đệm, vẫn giữ
    expect(summary(c.step([tip(0.3, -0.2)]))).toEqual(["release:60"]);
  });

  test("phím đen được chọn theo vị trí ngang, không phụ thuộc độ sâu", () => {
    const black = layout.keys.find((k) => k.midi === 61)!;
    const cx = black.x + black.width / 2;
    expect(keyUnderX(layout, cx)).toBe(61);
    const c = detector();
    c.step([tip(cx, -0.2)]);
    expect(summary(c.step([tip(cx, 0.9)]))).toEqual(["press:61"]);
  });

  test("trượt ngang sang phím khác cần 3 khung liên tiếp", () => {
    const c = detector();
    c.step([tip(0.3, -0.2)]);
    expect(summary(c.step([tip(0.3, 0.8)]))).toEqual(["press:60"]);
    expect(c.step([tip(1.5, 0.8)])).toEqual([]); // 1 khung thấy D4
    expect(c.step([tip(0.3, 0.8)])).toEqual([]); // quay lại C4 → huỷ ứng viên
    expect(c.hold([tip(1.5, 0.8)], 2)).toEqual([]);
    expect(summary(c.step([tip(1.5, 0.8)]))).toEqual(["release:60", "press:62"]);
  });

  test("ngón biến mất hoặc xuống quá cạnh dưới khung thì nhả", () => {
    const c = detector();
    c.step([tip(0.3, -0.2), tip(1.5, -0.2, 3)]);
    c.step([tip(0.3, 0.8), tip(1.5, 0.8, 3)]);
    expect(summary(c.step([tip(1.5, 0.8, 3)]))).toEqual(["release:60"]);
    expect(summary(c.step([tip(1.5, 1.3, 3)]))).toEqual(["release:62"]);
  });

  test("releaseAll nhả mọi phím đang nhấn", () => {
    const c = detector();
    c.step([tip(0.3, -0.2), tip(1.5, -0.2, 3)]);
    c.step([tip(0.3, 0.8), tip(1.5, 0.8, 3)]);
    expect(summary(c.d.releaseAll()).sort()).toEqual(["release:60", "release:62"]);
    expect(c.d.releaseAll()).toEqual([]);
  });

  // Khách báo 2026-09-19: vừa giơ tay lên (ngón cái nằm sẵn trong khung) đã có tiếng.
  test("ngón xuất hiện sẵn trong khung không nhấn, phải nhấc lên quá vạch rồi đưa xuống", () => {
    const c = detector();
    expect(c.step([tip(0.3, 0.8, 1)])).toEqual([]);
    expect(c.d.fingerStates().get("right:1")?.phase).toBe("blocked");
    expect(c.step([tip(0.3, 0.9, 1)])).toEqual([]);
    expect(c.step([tip(0.3, -0.2, 1)])).toEqual([]);
    expect(c.d.fingerStates().get("right:1")?.phase).toBe("armed");
    expect(summary(c.step([tip(0.3, 0.5, 1)]))).toEqual(["press:60"]);
    expect(c.d.fingerStates().get("right:1")).toMatchObject({ phase: "pressed", midi: 60 });
  });

  test("đưa tay từ dưới lên xuyên qua khung không nhấn", () => {
    const c = detector();
    const path = [1.4, 1.0, 0.7, 0.4, 0.05, -0.2];
    for (const y of path) expect(c.step([tip(0.3, y)])).toEqual([]);
    // Sau khi đã lên trên vạch, đưa xuống thì nhấn bình thường.
    expect(summary(c.step([tip(0.3, 0.3)]))).toEqual(["press:60"]);
  });

  test("ngón lọt vào khung từ hai bên (ngoài dải phím) không nhấn", () => {
    const c = detector();
    c.step([tip(-0.5, -0.2)]); // trên vạch nhưng ngoài dải phím
    expect(c.step([tip(-0.5, 0.5)])).toEqual([]); // xuống ngoài dải phím
    expect(c.step([tip(0.3, 0.5)])).toEqual([]); // trượt ngang vào phím
  });

  test("nhả do xuống quá cạnh dưới thì phải lên trên vạch mới nhấn lại", () => {
    const c = detector();
    c.step([tip(0.3, -0.2)]);
    expect(summary(c.step([tip(0.3, 0.5)]))).toEqual(["press:60"]);
    expect(summary(c.step([tip(0.3, 1.3)]))).toEqual(["release:60"]);
    expect(c.step([tip(0.3, 0.5)])).toEqual([]);
    c.hold([tip(0.3, -0.2)], 4);
    expect(summary(c.step([tip(0.3, 0.5)]))).toEqual(["press:60"]);
  });

  test("mất tay rồi thấy lại ngay trong khung không nhấn", () => {
    const c = detector();
    c.step([tip(0.3, -0.2)]);
    c.step([]); // mất tay khi ngón đang ở trên vạch
    expect(c.step([tip(0.3, 0.5)])).toEqual([]);
  });

  test("ngón ở dải quanh vạch chưa nhấn và giữ trạng thái sẵn sàng", () => {
    const c = detector();
    c.step([tip(0.3, -0.2)]);
    expect(c.step([tip(0.3, 0.02)])).toEqual([]);
    expect(c.d.fingerStates().get("right:2")?.phase).toBe("armed");
    expect(summary(c.step([tip(0.3, 0.2)]))).toEqual(["press:60"]);
  });

  /**
   * Khách báo 2026-09-19 đợt 2: "đưa tay lên 1 lát nó cũng loạn". Ngón giữ yên sát vạch, toạ độ MediaPipe dao động
   * quanh vạch; với ngưỡng cũ (vào 0.04 / ra 0.02) mỗi lần dao động là một lần nhấn.
   */
  test("ngón giữ yên sát vạch, toạ độ rung +-0.03 thì KHÔNG sinh nốt nào", () => {
    const c = detector();
    c.step([tip(0.3, -0.3)]); // sẵn sàng
    const noise = [0.03, -0.03, 0.02, -0.03, 0.03, -0.02, 0.01, -0.03, 0.03, -0.01, 0.02, -0.03];
    const events = noise.flatMap((y) => c.step([tip(0.3, y)]));
    expect(events).toEqual([]);
  });

  test("rung biên độ lớn hơn cả vùng chết vẫn bị thời gian tối thiểu ghìm lại", () => {
    const c = detector();
    c.step([tip(0.3, -0.3)]);
    // 30 khung (1 giây) đảo qua đảo lại hai bên vùng chết: không có ràng buộc thời gian thì mỗi hai khung một nốt.
    let presses = 0;
    for (let i = 0; i < 30; i++) presses += c.step([tip(0.3, i % 2 ? -0.2 : 0.3)]).filter((e) => e.type === "press").length;
    expect(presses).toBeLessThanOrEqual(6);
  });

  test("rung quanh vạch khi ĐANG nhấn không làm nốt tắt bật liên tục", () => {
    const c = detector();
    c.step([tip(0.3, -0.3)]);
    expect(summary(c.step([tip(0.3, 0.5)]))).toEqual(["press:60"]);
    // Ngón nhích lên qua vạch rồi xuống lại trong biên độ rung: vùng đệm giữ nguyên nốt.
    const events = [0.02, -0.03, 0.3, -0.02, 0.4].flatMap((y) => c.step([tip(0.3, y)]));
    expect(events).toEqual([]);
    expect(c.d.fingerStates().get("right:2")).toMatchObject({ phase: "pressed", midi: 60 });
  });

  test("hai lần nhấn thật liên tiếp vẫn nhận đủ (không bị bộ chống rung nuốt)", () => {
    const c = detector();
    c.step([tip(0.3, -0.3)]);
    expect(summary(c.step([tip(0.3, 0.5)]))).toEqual(["press:60"]);
    c.hold([tip(0.3, 0.5)], 3); // giữ khoảng 0,1 s như một nốt thật
    expect(summary(c.step([tip(0.3, -0.3)]))).toEqual(["release:60"]);
    c.hold([tip(0.3, -0.3)], 3);
    expect(summary(c.step([tip(0.3, 0.5)]))).toEqual(["press:60"]);
  });

  test("giới hạn ngón: chỉ ngón trỏ nhấn, các ngón khác trong khung không kêu", () => {
    const c = detector(new Set<Finger>([2]));
    const tips = [tip(0.3, -0.3, 2), tip(1.5, -0.3, 3), tip(2.5, -0.3, 4)];
    c.step(tips);
    const events = c.step([tip(0.3, 0.5, 2), tip(1.5, 0.5, 3), tip(2.5, 0.5, 4)]);
    expect(summary(events)).toEqual(["press:60"]);
    expect(c.d.fingerStates().get("right:3")?.phase).toBe("idle");
  });

  test("ngưỡng mặc định: vùng chết quanh vạch rộng hơn hẳn bản cũ (vào 0,04 / ra 0,02)", () => {
    expect(DEFAULT_ZONE_PRESS.enterMargin + DEFAULT_ZONE_PRESS.exitMargin).toBeGreaterThanOrEqual(0.08);
    expect(DEFAULT_ZONE_PRESS.minPressSec).toBeGreaterThan(0);
    expect(DEFAULT_ZONE_PRESS.minReleaseSec).toBeGreaterThan(0);
  });
  test("ngón dính theo: hạ ngón giữa, ngón áp út đi xuống theo một đoạn thì KHÔNG kêu", () => {
    const c = detector();
    c.step([tip(0.3, -0.3, 3), tip(1.5, -0.3, 4)]);
    // Ngón giữa xuống trước và sâu; ngón áp út bị kéo theo, qua vạch nhưng nông hơn nhiều.
    expect(summary(c.step([tip(0.3, 0.3, 3), tip(1.5, 0.0, 4)]))).toEqual(["press:60"]);
    expect(c.step([tip(0.3, 0.4, 3), tip(1.5, 0.12, 4)])).toEqual([]);
    expect(c.d.fingerStates().get("right:4")?.phase).toBe("blocked");
    // Ngón giữa nhấc lên: ngón áp út vẫn ở dưới vạch nhưng đã mất lượt, không tự kêu.
    c.hold([tip(0.3, -0.3, 3), tip(1.5, 0.12, 4)], 6);
    expect(c.d.fingerStates().get("right:4")?.phase).toBe("blocked");
  });

  test("hạ cả bàn tay (hợp âm): các đầu ngón xuống gần bằng nhau thì kêu đủ", () => {
    const c = detector();
    c.step([tip(0.3, -0.3, 1), tip(2.5, -0.3, 3), tip(4.5, -0.3, 5)]);
    const events = c.step([tip(0.3, 0.3, 1), tip(2.5, 0.35, 3), tip(4.5, 0.3, 5)]);
    expect(summary(events).sort()).toEqual(["press:60", "press:64", "press:67"]);
  });

  test("chơi liền tiếng: ngón trước còn giữ lâu, ngón sau hạ nông hơn vẫn kêu", () => {
    const c = detector();
    c.step([tip(0.3, -0.3, 1), tip(2.5, -0.3, 3)]);
    expect(summary(c.step([tip(0.3, 0.6, 1), tip(2.5, -0.3, 3)]))).toEqual(["press:60"]);
    c.hold([tip(0.3, 0.6, 1), tip(2.5, -0.3, 3)], 12); // giữ 0,4 s, quá cửa sổ ngón dẫn
    expect(summary(c.step([tip(0.3, 0.6, 1), tip(2.5, 0.2, 3)]))).toEqual(["press:64"]);
  });

  test("ngón dính theo chỉ xét trong CÙNG một tay: tay kia vẫn nhấn bình thường", () => {
    const c = detector();
    c.step([tip(0.3, -0.3, 3, "left"), tip(4.5, -0.3, 2, "right")]);
    const events = c.step([tip(0.3, 0.6, 3, "left"), tip(4.5, 0.1, 2, "right")]);
    expect(summary(events).sort()).toEqual(["press:60", "press:67"]);
  });
});

describe("mỗi tay một nốt (singlePerHand)", () => {
  /** Bọc detector có bật/tắt mỗi tay một nốt. */
  function single(on: boolean) {
    const d = new ZonePressDetector();
    let t = 0;
    return {
      step(tips: FingertipOnKeyboard[]) {
        t += FRAME;
        return d.update(tips, layout, { time: t, singlePerHand: on });
      },
      hold(tips: FingertipOnKeyboard[], frames: number) {
        const out: { type: string; midi: number }[] = [];
        for (let i = 0; i < frames; i++) out.push(...this.step(tips));
        return out;
      },
      phases: () => [...d.fingerStates().values()].map((s) => `${s.finger}:${s.phase}`).sort(),
    };
  }
  // Ba ngón của tay phải, ba phím trắng cạnh nhau, đầu ngón xuống gần bằng nhau (trong leadGap) như khi hạ cả bàn tay.
  const above = () => [tip(0.5, -0.1, 1), tip(1.5, -0.1, 2), tip(2.5, -0.1, 3)];
  const down = () => [tip(0.5, 0.1, 1), tip(1.5, 0.12, 2), tip(2.5, 0.08, 3)];

  test("tắt: hạ cả bàn tay thì cả ba ngón cùng nhấn (hành vi cũ, để chơi hợp âm)", () => {
    const c = single(false);
    c.hold(above(), 3);
    expect(summary(c.step(down())).filter((e) => e.startsWith("press"))).toHaveLength(3);
  });

  test("bật: hạ cả bàn tay chỉ ngón SÂU NHẤT nhấn, hai ngón kia bị chặn", () => {
    const c = single(true);
    c.hold(above(), 3);
    const evs = summary(c.step(down()));
    expect(evs).toEqual(["press:62"]); // ngón 2 ở x=1.5 (Rê) xuống sâu nhất 0.12
    expect(c.phases()).toEqual(["1:blocked", "2:pressed", "3:blocked"]);
    // Giữ nguyên nhiều khung: không thêm nốt nào
    expect(c.hold(down(), 10)).toHaveLength(0);
  });

  test("bật: ngón khác xuống sau một khung vẫn bị chặn chừng nào tay còn giữ phím", () => {
    const c = single(true);
    c.hold(above(), 3);
    expect(summary(c.step([tip(0.5, -0.1, 1), tip(1.5, 0.1, 2), tip(2.5, -0.1, 3)]))).toEqual(["press:62"]);
    expect(c.hold([tip(0.5, 0.1, 1), tip(1.5, 0.1, 2), tip(2.5, 0.1, 3)], 10)).toHaveLength(0);
  });

  test("bật: nhấc tay lên quá vạch rồi hạ lại thì được nốt tiếp theo (ngón khác dẫn)", () => {
    const c = single(true);
    c.hold(above(), 3);
    c.step(down());
    c.hold(down(), 5); // qua minPressSec
    const lifted = summary(c.hold(above(), 3));
    expect(lifted).toEqual(["release:62"]);
    // Lần hạ thứ hai: ngón 3 (Mi, x=2.5) sâu nhất
    const evs = summary(c.hold([tip(0.5, 0.08, 1), tip(1.5, 0.08, 2), tip(2.5, 0.14, 3)], 5));
    expect(evs).toEqual(["press:64"]);
  });

  test("bật: hai tay độc lập, mỗi tay vẫn được một nốt", () => {
    const c = single(true);
    const up = [tip(0.5, -0.1, 2, "left"), tip(4.5, -0.1, 2, "right")];
    c.hold(up, 3);
    const evs = summary(c.step([tip(0.5, 0.1, 2, "left"), tip(4.5, 0.1, 2, "right")])).sort();
    expect(evs).toEqual(["press:60", "press:67"]);
  });
});

describe("chọn làn theo trung vị toạ độ ngang (xWindow)", () => {
  function det(xWindow: number) {
    const d = new ZonePressDetector({ ...DEFAULT_ZONE_PRESS, xWindow });
    let t = 0;
    return (tips: FingertipOnKeyboard[]) => {
      t += FRAME;
      return d.update(tips, layout, { time: t });
    };
  }
  // Ranh giới Mi (x 2..3) / Fa (x 3..4) ở x = 3 (không có phím đen chen giữa). Ngón ở trên vạch rung quanh ranh giới,
  // đa số khung nằm bên Mi, rồi vượt vạch đúng lúc rung sang bên Fa.
  const jitter = [2.8, 3.1, 2.85, 2.9];
  test("không có cửa sổ: nhấn rơi vào làn của đúng khung vượt vạch (Fa)", () => {
    const step = det(1);
    for (const x of jitter) step([tip(x, -0.1)]);
    expect(summary(step([tip(3.05, 0.1)]))).toEqual(["press:65"]);
  });
  test("cửa sổ 5 khung: lấy trung vị nên vẫn là làn đa số (Mi)", () => {
    const step = det(5);
    for (const x of jitter) step([tip(x, -0.1)]);
    expect(summary(step([tip(3.05, 0.1)]))).toEqual(["press:64"]);
  });
  test("dời ngón hẳn sang phím khác rồi nhấn thì vẫn đúng phím mới", () => {
    const step = det(5);
    for (let i = 0; i < 5; i++) step([tip(0.5, -0.1)]);
    for (let i = 0; i < 5; i++) step([tip(2.5, -0.1)]);
    expect(summary(step([tip(2.5, 0.1)]))).toEqual(["press:64"]);
  });
});

describe("ngón cái và hợp âm (khách 2026-11-22)", () => {
  /** Bọc detector với tùy chọn tùy ý của mỗi khung. */
  function withOpts(opts: Omit<ZonePressUpdateOptions, "time">) {
    const d = new ZonePressDetector();
    let t = 0;
    return {
      d,
      step(tips: FingertipOnKeyboard[]) {
        t += FRAME;
        return d.update(tips, layout, { time: t, ...opts });
      },
      hold(tips: FingertipOnKeyboard[], frames: number) {
        const out: { type: string; midi: number }[] = [];
        for (let i = 0; i < frames; i++) out.push(...this.step(tips));
        return out;
      },
    };
  }

  test("ngón cái được miễn luật ngón dính theo: trỏ xuống sâu trước, ngón cái qua vạch nông hơn vẫn kêu", () => {
    const c = withOpts({});
    c.step([tip(0.3, -0.3, 1), tip(1.5, -0.3, 2)]);
    expect(summary(c.step([tip(0.3, -0.1, 1), tip(1.5, 0.4, 2)]))).toEqual(["press:62"]);
    // Ngón cái qua vạch nhưng nông hơn ngón trỏ 0,3 (quá leadGap 0,08): ngón áp út ở tình huống này bị chặn, ngón cái thì không.
    expect(summary(c.step([tip(0.3, 0.1, 1), tip(1.5, 0.4, 2)]))).toEqual(["press:60"]);
  });

  test("độ lệch ngón cái: vạch của ngón cái cao hơn đúng bằng độ lệch", () => {
    const plain = withOpts({});
    plain.step([tip(0.3, -0.3, 1)]);
    expect(plain.step([tip(0.3, 0.0, 1)])).toEqual([]); // chưa tới ngưỡng nhấn 0,05
    const lifted = withOpts({ fingerOffsets: { right: { 1: 0.15 } } });
    lifted.step([tip(0.3, -0.3, 1)]);
    expect(summary(lifted.step([tip(0.3, 0.0, 1)]))).toEqual(["press:60"]); // 0,0 + 0,15 = 0,15 > 0,05
    // Độ lệch chỉ áp cho ngón cái của tay được khai báo: ngón trỏ cùng tay và ngón cái tay kia giữ nguyên.
    const other = withOpts({ fingerOffsets: { right: { 1: 0.15 } } });
    other.step([tip(0.3, -0.3, 2), tip(2.5, -0.3, 1, "left")]);
    expect(other.step([tip(0.3, 0.0, 2), tip(2.5, 0.0, 1, "left")])).toEqual([]);
  });

  test("độ lệch ngón cái cũng dời ngưỡng nhả và ngưỡng sẵn sàng", () => {
    const c = withOpts({ fingerOffsets: { right: { 1: 0.2 } } });
    c.step([tip(0.3, -0.3, 1)]); // -0,1 hiệu dụng: trên vạch -> sẵn sàng
    expect(summary(c.step([tip(0.3, 0.0, 1)]))).toEqual(["press:60"]);
    c.hold([tip(0.3, 0.0, 1)], 4);
    expect(c.step([tip(0.3, -0.2, 1)])).toEqual([]); // hiệu dụng 0,0: vẫn dưới vạch, giữ
    expect(summary(c.step([tip(0.3, -0.3, 1)]))).toEqual(["release:60"]); // hiệu dụng -0,1 < -0,035: nhả
  });

  test("tay được bài yêu cầu hợp âm: bật mỗi tay một nốt vẫn hạ ba ngón ra ba nốt, tay kia vẫn một nốt", () => {
    const chord = withOpts({ singlePerHand: true, chordHands: new Set<Hand>(["left"]) });
    chord.step([tip(0.5, -0.1, 1, "left"), tip(1.5, -0.1, 2, "left"), tip(2.5, -0.1, 3, "left")]);
    // Độ sâu chênh nhau tới 0,3 (vượt leadGap) vẫn kêu đủ vì tay trái đang được phép hợp âm.
    const evs = chord.step([tip(0.5, 0.1, 1, "left"), tip(1.5, 0.4, 2, "left"), tip(2.5, 0.25, 3, "left")]);
    expect(summary(evs).sort()).toEqual(["press:60", "press:62", "press:64"]);
    const right = withOpts({ singlePerHand: true, chordHands: new Set<Hand>(["left"]) });
    right.step([tip(0.5, -0.1, 1), tip(1.5, -0.1, 2), tip(2.5, -0.1, 3)]);
    expect(summary(right.step([tip(0.5, 0.1, 1), tip(1.5, 0.12, 2), tip(2.5, 0.08, 3)]))).toEqual(["press:62"]);
  });

  test("tính độ lệch ngón cái từ mẫu hiệu chỉnh", () => {
    const n = 20;
    const samples = new Map<Finger, number[]>([
      [1, Array.from({ length: n }, (_, i) => -0.2 + (i % 3) * 0.01)],
      [2, Array.from({ length: n }, (_, i) => 0.0 + (i % 3) * 0.01)],
      [3, Array.from({ length: n }, (_, i) => 0.02 + (i % 3) * 0.01)],
    ]);
    expect(thumbOffsetFromSamples(samples)).toBeCloseTo(0.21, 2);
    // Thiếu mẫu ngón cái, hoặc không có cả trỏ lẫn giữa -> null
    expect(thumbOffsetFromSamples(new Map([[1, [0.1, 0.2]], [2, samples.get(2)!]]))).toBeNull();
    expect(thumbOffsetFromSamples(new Map([[1, samples.get(1)!]]))).toBeNull();
    // Ngón cái thấp hơn ngón trỏ (vô lý) -> 0; quá lớn -> kẹp
    expect(thumbOffsetFromSamples(new Map([[1, samples.get(2)!], [2, samples.get(1)!]]))).toBe(0);
    expect(thumbOffsetFromSamples(new Map([[1, Array(n).fill(-1)], [2, Array(n).fill(0)]]))).toBe(THUMB_OFFSET_MAX);
  });
});

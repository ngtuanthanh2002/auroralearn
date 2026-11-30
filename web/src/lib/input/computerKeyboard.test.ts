// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { attachComputerKeyboard, codeFromKey, KEY_SEMITONES, KEYBOARD_SPAN, keyHintMap, keyLabel, LANE_KEY_ORDER, pianoKeyLabel, resolveKey } from "./computerKeyboard";
import { InputBus } from "./inputBus";

const isBlack = (midi: number) => [1, 3, 6, 8, 10].includes(midi % 12);

// Khách 19.09.26: "hàng số là nốt đen, các hàng chữ phải đi được hết phím trắng"; trước đó: phím trùng, thiếu 3 phím trắng.
describe("bố cục bàn phím máy tính", () => {
  test("không có hai phím nào ra cùng một nốt", () => {
    const semis = Object.values(KEY_SEMITONES);
    expect(new Set(semis).size).toBe(semis.length);
  });

  test("mọi phím CHỮ ra phím trắng, mọi phím SỐ ra phím đen", () => {
    for (const [code, semi] of Object.entries(KEY_SEMITONES)) {
      const midi = 48 + semi;
      if (code.startsWith("Digit") || code === "Minus" || code === "Equal") expect(isBlack(midi)).toBe(true);
      else expect(isBlack(midi)).toBe(false);
    }
  });

  test("hàng chữ đi hết 22 phím trắng C3..C6 theo thứ tự đọc: Q..] rồi A..;", () => {
    const order = ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon"];
    const whites = Array.from({ length: 37 }, (_, i) => 48 + i).filter((m) => !isBlack(m));
    expect(order.map((c) => resolveKey(c, 48))).toEqual(whites);
    expect(resolveKey("Semicolon", 48)).toBe(84); // Đô 6: phím trắng ngoài cùng bên phải
  });

  test("hàng số = 12 phím đen đầu tiên theo thứ tự; 3 phím đen cao nhất bấm bằng Shift + phím trắng", () => {
    const blacks = Array.from({ length: 37 }, (_, i) => 48 + i).filter(isBlack);
    const digits = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"];
    expect(digits.map((c) => resolveKey(c, 48))).toEqual(blacks.slice(0, 12));
    // Fa#5, Sol#5, La#5
    expect(resolveKey("KeyH", 48, null, true)).toBe(78);
    expect(resolveKey("KeyJ", 48, null, true)).toBe(80);
    expect(resolveKey("KeyK", 48, null, true)).toBe(82);
    // Shift + Mi / Si: không có phím đen -> không kêu
    expect(resolveKey("KeyE", 48, null, true)).toBeNull();
    expect(resolveKey("KeyU", 48, null, true)).toBeNull();
    // Shift + Đô = Đô# (trùng nốt với phím số 1: cùng một nốt, hai cách bấm)
    expect(resolveKey("KeyQ", 48, null, true)).toBe(resolveKey("Digit1", 48));
  });

  test("mọi nốt của 3 quãng tám đều bấm được và có chữ gợi ý", () => {
    const map = keyHintMap(48);
    for (let m = 48; m < 48 + KEYBOARD_SPAN; m++) expect(map[m]).toBeTruthy();
    expect(pianoKeyLabel(78, 48)).toBe("Shift H");
    expect(pianoKeyLabel(49, 48)).toBe("1");
    expect(pianoKeyLabel(48, 48)).toBe("Q");
    expect(pianoKeyLabel(85, 48)).toBeNull();
  });

  test("chữ in trên phím đàn", () => {
    expect(keyLabel("KeyZ")).toBe("Z");
    expect(keyLabel("Digit7")).toBe("7");
    expect(keyLabel("BracketRight")).toBe("]");
    expect(keyLabel("Equal")).toBe("=");
  });

  test("bố cục làn (đàn tranh, đàn nguyệt): phím chữ thứ i -> làn i, cùng thứ tự với phím trắng piano", () => {
    const lanes = [55, 57, 60, 62, 64];
    expect(resolveKey("KeyQ", 48, lanes)).toBe(55);
    expect(resolveKey("KeyE", 48, lanes)).toBe(60);
    expect(resolveKey(LANE_KEY_ORDER[5], 48, lanes)).toBeNull();
    expect(keyHintMap(48, lanes)).toEqual({ 55: "Q", 57: "W", 60: "E", 62: "R", 64: "T" });
  });
});

/**
 * Khách báo 19.09.26: "bấm liên tiếp từ Q-P thì oke mà qua phím [ ] là ngưng".
 * Nguyên nhân khả dĩ nhất: bộ gõ tiếng Việt đổi [ ] thành ư ơ và gửi vào trình duyệt dưới dạng ký tự Unicode, khi đó
 * `KeyboardEvent.code` không còn là "BracketLeft"/"BracketRight". Dưới đây mô phỏng đúng sự kiện bàn phím đó.
 */
describe("bộ gõ tiếng Việt / bàn phím không phải US", () => {
  test("ký tự ư ơ suy ra đúng phím [ ]", () => {
    expect(codeFromKey("ư")).toBe("BracketLeft");
    expect(codeFromKey("Ư")).toBe("BracketLeft");
    expect(codeFromKey("ơ")).toBe("BracketRight");
    expect(codeFromKey("[")).toBe("BracketLeft");
    expect(codeFromKey("q")).toBe("KeyQ");
    expect(codeFromKey("3")).toBe("Digit3");
    expect(codeFromKey("Enter")).toBeNull();
  });

  test("gõ phím [ ] khi bộ gõ tiếng Việt bật vẫn ra đúng nốt và vẫn nhả được", () => {
    const bus = new InputBus();
    const events: { type: string; midi: number }[] = [];
    bus.subscribe((e) => events.push({ type: e.type, midi: e.midi }));
    const imeStates: boolean[] = [];
    const detach = attachComputerKeyboard(bus, {
      resolve: (code, shift) => resolveKey(code, 48, null, shift),
      onImeState: (on) => imeStates.push(on),
    });
    // Unikey nuốt phím gốc và gửi ký tự: code rỗng, key = "ư".
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ư", code: "" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ơ", code: "" }));
    expect(events).toEqual([
      { type: "noteon", midi: 65 }, // Fa 4 (phím [)
      { type: "noteon", midi: 67 }, // Sol 4 (phím ])
    ]);
    expect(imeStates).toEqual([true]); // chỉ báo một lần khi bật
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "ư", code: "" }));
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "ơ", code: "" }));
    expect(events.filter((e) => e.type === "noteoff").map((e) => e.midi)).toEqual([65, 67]);
    detach();
  });

  test("nốt nhận qua ký tự tự nhả nếu không có keyup (bộ gõ chỉ gửi phím xuống)", () => {
    vi.useFakeTimers();
    const bus = new InputBus();
    const events: { type: string; midi: number }[] = [];
    bus.subscribe((e) => events.push({ type: e.type, midi: e.midi }));
    const detach = attachComputerKeyboard(bus, { resolve: (code, shift) => resolveKey(code, 48, null, shift) });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ư", code: "" }));
    expect(events).toEqual([{ type: "noteon", midi: 65 }]);
    vi.advanceTimersByTime(2000);
    expect(events).toEqual([
      { type: "noteon", midi: 65 },
      { type: "noteoff", midi: 65 },
    ]);
    detach();
    vi.useRealTimers();
  });

  test("phím bình thường vẫn ưu tiên e.code và không hẹn giờ tự nhả", () => {
    vi.useFakeTimers();
    const bus = new InputBus();
    const events: { type: string; midi: number }[] = [];
    bus.subscribe((e) => events.push({ type: e.type, midi: e.midi }));
    const detach = attachComputerKeyboard(bus, { resolve: (code, shift) => resolveKey(code, 48, null, shift) });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "q", code: "KeyQ" }));
    vi.advanceTimersByTime(5000);
    expect(events).toEqual([{ type: "noteon", midi: 48 }]); // vẫn đang giữ
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "q", code: "KeyQ" }));
    expect(events).toEqual([
      { type: "noteon", midi: 48 },
      { type: "noteoff", midi: 48 },
    ]);
    detach();
    vi.useRealTimers();
  });

  test("chuyển bộ gõ về chữ E thì báo tắt, bật lại thì báo bật (user báo 2026-09-20: lời nhắc cứ nằm đó)", () => {
    const bus = new InputBus();
    const imeStates: boolean[] = [];
    const detach = attachComputerKeyboard(bus, {
      resolve: (code, shift) => resolveKey(code, 48, null, shift),
      onImeState: (on) => imeStates.push(on),
    });
    const go = (key: string, code: string) => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key, code }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key, code }));
    };
    go("ư", ""); // bộ gõ tiếng Việt đang bật
    go("ư", ""); // vẫn bật: không báo lại
    expect(imeStates).toEqual([true]);
    go("[", "BracketLeft"); // đã chuyển sang chữ E
    expect(imeStates).toEqual([true, false]);
    go("]", "BracketRight"); // vẫn tắt: không báo lại
    expect(imeStates).toEqual([true, false]);
    go("ơ", ""); // bật lại
    expect(imeStates).toEqual([true, false, true]);
    // Phím chữ thường không nói lên điều gì (bộ gõ tiếng Việt vẫn giữ nguyên code của phím chữ).
    go("q", "KeyQ");
    expect(imeStates).toEqual([true, false, true]);
    detach();
  });
});

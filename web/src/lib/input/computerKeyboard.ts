import type { InputBus } from "./inputBus";
import { nowSeconds } from "./types";

/**
 * Bàn phím máy tính -> nốt. Dùng `KeyboardEvent.code` (vị trí vật lý) để không phụ thuộc bố cục/ngôn ngữ gõ.
 *
 * Bố cục theo yêu cầu khách (19.09.26): "hàng số là nốt đen, các hàng chữ đi được hết phím trắng".
 * - PHÍM TRẮNG = chữ cái, đọc từ trái sang phải như đọc chữ: hàng Q (Q W E R T Y U I O P [ ]) = Đô gốc .. Sol, rồi hàng
 *   A (A S D F G H J K L ;) = La .. Đô cao hơn 3 quãng tám. Đủ 22 phím trắng của 3 quãng tám.
 * - PHÍM ĐEN = hàng số theo thứ tự (1 = Đô# gốc, 2 = Rê#, 3 = Fa#, ... = (dấu bằng) = Rê# của quãng tám thứ ba). Hàng
 *   số chỉ có 12 phím nên 3 phím đen cao nhất (Fa#, Sol#, La#) dùng quy tắc chung: SHIFT + phím trắng = nốt thăng liền
 *   bên phải (nếu có phím đen ở đó). Chữ in trên từng phím đàn cho biết phải bấm gì.
 * Hai tay: tay trái hàng Q (các nốt trầm), tay phải hàng A (các nốt cao), bấm nhiều phím cùng lúc được.
 *
 * Lịch sử: bản đầu chồng hai hàng lên nhau (Q trùng dấu phẩy...) và thiếu 3 phím trắng; bản 19.09.26 sáng dùng hàng A
 * làm phím đen cho tay trái, khách thấy khó hiểu vì "hàng chữ A-L ra nốt đen mà hàng số cũng vậy".
 */
const WHITE_CODES = [
  "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight",
  "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon",
] as const;
const BLACK_CODES = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"] as const;

/** Số nốt bàn phím máy tính phủ được (từ nốt gốc). */
export const KEYBOARD_SPAN = 37;

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_PCS = [1, 3, 6, 8, 10];
/** Nửa cung (so với nốt gốc Đô) của phím trắng / phím đen thứ i. */
const whiteSemi = (i: number) => 12 * Math.floor(i / 7) + WHITE_PCS[i % 7];
const blackSemi = (i: number) => 12 * Math.floor(i / 5) + BLACK_PCS[i % 5];

export const KEY_SEMITONES: Readonly<Record<string, number>> = Object.fromEntries([
  ...WHITE_CODES.map((c, i) => [c, whiteSemi(i)] as const),
  ...BLACK_CODES.map((c, i) => [c, blackSemi(i)] as const),
]);


/**
 * Thứ tự phím cho nhạc cụ dạng LÀN (đàn tranh, đàn nguyệt): làn thứ i gán phím chữ thứ i, cùng thứ tự đọc với phím
 * trắng của piano (hàng Q rồi hàng A), thiếu thì dùng tiếp hàng Z.
 */
export const LANE_KEY_ORDER: readonly string[] = [
  ...WHITE_CODES,
  "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash",
];

const SYMBOL_LABELS: Record<string, string> = {
  Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]",
};

/** Chữ in trên phím máy tính ứng với `code` ("KeyZ" -> "Z", "Digit2" -> "2", "Comma" -> ","). */
export function keyLabel(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return SYMBOL_LABELS[code] ?? code;
}

/**
 * Ký tự trên phím -> `KeyboardEvent.code` tương ứng của bàn phím US.
 *
 * Dùng khi `e.code` không cho ra nốt nào. Hai trường hợp gặp thật:
 * - **Bộ gõ tiếng Việt** (Unikey, EVKey...) đang bật: phím `[` và `]` được bộ gõ đổi thẳng thành "ư" và "ơ" (quy ước
 *   chung của cả kiểu Telex lẫn VNI) rồi gửi vào trình duyệt dưới dạng ký tự Unicode, nên sự kiện bàn phím KHÔNG còn
 *   `code` là "BracketLeft"/"BracketRight". Khách báo 19.09.26 (ảnh trang Chơi tự do): "bấm liên tiếp từ Q-P thì oke mà
 *   qua phím [ ] là ngưng". [CẦN VERIFY với khách là đang bật bộ gõ tiếng Việt]
 * - Bàn phím không phải US (AZERTY, QWERTZ): người dùng bấm phím có in ký tự `;` `-` `=`... ở vị trí khác.
 */
const CHAR_TO_CODE: Readonly<Record<string, string>> = {
  // Bộ gõ tiếng Việt đổi [ ] { } thành ư ơ Ư Ơ.
  "ư": "BracketLeft", "Ư": "BracketLeft", "[": "BracketLeft", "{": "BracketLeft",
  "ơ": "BracketRight", "Ơ": "BracketRight", "]": "BracketRight", "}": "BracketRight",
  ";": "Semicolon", ":": "Semicolon",
  "-": "Minus", "_": "Minus",
  "=": "Equal", "+": "Equal",
  "'": "Quote", '"': "Quote",
  ",": "Comma", "<": "Comma",
  ".": "Period", ">": "Period",
  "/": "Slash", "?": "Slash",
};

/** Code suy ra từ ký tự người dùng gõ (chữ cái và chữ số quy về phím US cùng tên). */
export function codeFromKey(key: string): string | null {
  if (key.length !== 1) return null;
  if (/^[a-zA-Z]$/.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  return CHAR_TO_CODE[key] ?? null;
}

/** Ký tự chỉ xuất hiện khi bộ gõ tiếng Việt đang bật (dùng để nhắc người dùng, không chặn gì). */
const VIETNAMESE_IME_CHARS = /[ăâđêôơưĂÂĐÊÔƠƯ]/;

/** Chữ gợi ý cho từng nửa cung: phím có sẵn thì là chữ phím; phím đen chỉ bấm được bằng Shift thì "Shift + chữ". */
const LABEL_BY_SEMITONE: string[] = (() => {
  const out: string[] = [];
  for (const [code, semi] of Object.entries(KEY_SEMITONES)) out[semi] = keyLabel(code);
  WHITE_CODES.forEach((code, i) => {
    const sharp = whiteSemi(i) + 1;
    if (out[sharp] === undefined && BLACK_PCS.includes(sharp % 12) && sharp < KEYBOARD_SPAN) out[sharp] = `Shift ${keyLabel(code)}`;
  });
  return out;
})();

/** Chữ phím máy tính gõ ra nốt `midi` ở bố cục piano (nốt gốc `baseMidi`), null nếu nằm ngoài 3 quãng tám. */
export function pianoKeyLabel(midi: number, baseMidi: number): string | null {
  return LABEL_BY_SEMITONE[midi - baseMidi] ?? null;
}

export function codeToSemitone(code: string): number | null {
  return code in KEY_SEMITONES ? KEY_SEMITONES[code] : null;
}

/**
 * Bảng midi -> chữ trên phím máy tính, để in lên phím đàn / làn. `targets` có thì dùng bố cục làn (phím thứ i -> làn i),
 * không có thì dùng bố cục piano tính từ `baseMidi`.
 */
export function keyHintMap(baseMidi: number, targets?: readonly number[] | null): Record<number, string> {
  const out: Record<number, string> = {};
  if (targets) {
    targets.forEach((midi, i) => {
      const code = LANE_KEY_ORDER[i];
      if (code) out[midi] = keyLabel(code);
    });
    return out;
  }
  LABEL_BY_SEMITONE.forEach((label, semi) => {
    if (label) out[baseMidi + semi] = label;
  });
  return out;
}

/** Nốt ứng với phím `code` (kèm Shift hay không), hoặc null nếu phím không gán nốt. */
export function resolveKey(code: string, baseMidi: number, targets?: readonly number[] | null, shift = false): number | null {
  if (targets) {
    const i = LANE_KEY_ORDER.indexOf(code);
    return i >= 0 && i < targets.length ? targets[i] : null;
  }
  const semi = codeToSemitone(code);
  if (semi === null) return null;
  // Shift + phím trắng = nốt thăng liền bên phải (chỉ khi đó là phím đen: Mi và Si không có thăng).
  if (shift && (WHITE_CODES as readonly string[]).includes(code)) {
    return BLACK_PCS.includes((semi + 1) % 12) && semi + 1 < KEYBOARD_SPAN ? baseMidi + semi + 1 : null;
  }
  return baseMidi + semi;
}

export interface ComputerKeyboardOptions {
  /** Nốt ứng với phím (và Shift), đọc tại thời điểm nhấn (bố cục có thể đổi khi đang mở trang). */
  resolve: (code: string, shift: boolean) => number | null;
  /** Mũi tên trái/phải: dời quãng tám (-1 / +1). Không truyền thì mũi tên không làm gì. */
  onShift?: (direction: -1 | 1) => void;
  /**
   * Báo trạng thái bộ gõ tiếng Việt, gọi mỗi khi trạng thái ĐỔI (không gọi lặp):
   * - `true` khi nhận được ký tự chỉ có ở bộ gõ tiếng Việt (ư, ơ, ă, â, đ, ê, ô);
   * - `false` khi phím `[` hoặc `]` về đúng `code` gốc, tức người dùng đã chuyển bộ gõ sang chữ E.
   * Chỉ hai phím đó cho biết chắc: bộ gõ tiếng Việt vẫn để nguyên `code` của các phím chữ.
   */
  onImeState?: (on: boolean) => void;
  velocity?: number;
}

/**
 * Nốt nhận qua ký tự (bộ gõ tiếng Việt gửi ký tự Unicode) tự nhả sau chừng này nếu không thấy `keyup` khớp.
 * Cần vì không có gì bảo đảm bộ gõ gửi đủ cặp xuống/lên; thiếu nhả thì nốt kêu mãi.
 */
const CHAR_AUTO_RELEASE_MS = 1500;

export function attachComputerKeyboard(bus: InputBus, options: ComputerKeyboardOptions): () => void {
  const velocity = options.velocity ?? 0.8;
  /** Phím đang giữ, khóa là `code` (thật hoặc suy ra từ ký tự). */
  const active = new Map<string, { midi: number; timer: ReturnType<typeof setTimeout> | null }>();
  /** null = chưa biết. Chỉ gọi `onImeState` khi giá trị đổi. */
  let imeOn: boolean | null = null;

  const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

  /**
   * Code dùng cho sự kiện này: ưu tiên `e.code`; nếu code không gán nốt nào thì suy ra từ ký tự đang gõ.
   * Trả về cả cờ `fromChar` để biết có cần hẹn giờ tự nhả không.
   */
  const codeOf = (e: KeyboardEvent): { code: string; fromChar: boolean } | null => {
    if (e.code && options.resolve(e.code, false) !== null) return { code: e.code, fromChar: false };
    const alt = codeFromKey(e.key);
    if (alt && options.resolve(alt, false) !== null) return { code: alt, fromChar: true };
    return e.code ? { code: e.code, fromChar: false } : null;
  };

  const release = (code: string) => {
    const entry = active.get(code);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    active.delete(code);
    bus.emit({ type: "noteoff", midi: entry.midi, velocity: 0, time: nowSeconds(), source: "keyboard" });
  };

  const onDown = (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    // Bộ gõ tiếng Việt gửi ký tự có dấu -> đang bật. Phím [ ] về đúng code gốc -> đã chuyển sang chữ E.
    const imeSignal = VIETNAMESE_IME_CHARS.test(e.key)
      ? true
      : (e.code === "BracketLeft" || e.code === "BracketRight") && (e.key === "[" || e.key === "]" || e.key === "{" || e.key === "}")
        ? false
        : null;
    if (imeSignal !== null && imeSignal !== imeOn) {
      imeOn = imeSignal;
      options.onImeState?.(imeSignal);
    }
    if ((e.code === "ArrowLeft" || e.code === "ArrowRight") && options.onShift) {
      options.onShift(e.code === "ArrowLeft" ? -1 : 1);
      e.preventDefault();
      return;
    }
    const resolved = codeOf(e);
    if (!resolved || active.has(resolved.code)) return;
    // Shift: bộ gõ gửi ký tự viết hoa nên không còn thấy phím Shift -> lấy theo `e.shiftKey`, vẫn đúng.
    const midi = options.resolve(resolved.code, e.shiftKey);
    if (midi === null) return;
    const timer = resolved.fromChar ? setTimeout(() => release(resolved.code), CHAR_AUTO_RELEASE_MS) : null;
    active.set(resolved.code, { midi, timer });
    bus.emit({ type: "noteon", midi, velocity, time: nowSeconds(), source: "keyboard" });
    e.preventDefault();
  };

  const onUp = (e: KeyboardEvent) => {
    if (e.code && active.has(e.code)) {
      release(e.code);
      return;
    }
    const alt = codeFromKey(e.key);
    if (alt && active.has(alt)) release(alt);
  };

  const onBlur = () => {
    for (const entry of active.values()) if (entry.timer) clearTimeout(entry.timer);
    active.clear();
    bus.releaseAll("keyboard");
  };

  window.addEventListener("keydown", onDown);
  window.addEventListener("keyup", onUp);
  window.addEventListener("blur", onBlur);
  return () => {
    window.removeEventListener("keydown", onDown);
    window.removeEventListener("keyup", onUp);
    window.removeEventListener("blur", onBlur);
    onBlur();
  };
}

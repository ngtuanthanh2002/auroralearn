import { create } from "zustand";
import { KEYBOARD_SPAN } from "@/lib/input/computerKeyboard";

/**
 * Bố cục bàn phím máy tính đang dùng, chung cho bộ nhận phím (`usePianoEngine`), chữ gợi ý in trên phím đàn / làn, và
 * nút bật/tắt gợi ý. Khách báo 19.09.26: "thao tác bàn phím trên máy tính khó nhớ quá" -> in chữ phím lên từng phím đàn.
 */
interface KeyboardMapState {
  /** Nốt của phím Z (bố cục piano). */
  base: number;
  /** Bố cục làn (đàn tranh / đàn nguyệt): phím thứ i -> làn i. null = bố cục piano. */
  targets: readonly number[] | null;
  /** Hiện chữ phím máy tính trên phím đàn. */
  showHints: boolean;
  /**
   * Đã thấy dấu hiệu bộ gõ tiếng Việt (Unikey, EVKey) đang bật. Bộ gõ đổi phím `[` `]` thành "ư" "ơ" nên hai phím đó
   * không còn `KeyboardEvent.code` bình thường; app vẫn nhận được nhờ suy ra từ ký tự, nhưng nên nhắc người dùng.
   */
  imeDetected: boolean;
  /** Người dùng đã bấm đóng lời nhắc. Tự bỏ khi bộ gõ tắt rồi bật lại. */
  imeDismissed: boolean;
  setBase: (base: number) => void;
  /** Mũi tên trái/phải: dời một quãng tám, giữ trong dải piano 88 phím. */
  shift: (direction: -1 | 1) => void;
  setTargets: (targets: readonly number[] | null) => void;
  setShowHints: (show: boolean) => void;
  setImeDetected: (on: boolean) => void;
  dismissIme: () => void;
}

const HINTS_KEY = "aurora.keyboard.hints";
const MIN_BASE = 21;
const MAX_BASE = 108 - (KEYBOARD_SPAN - 1);

export const useKeyboardMapStore = create<KeyboardMapState>()((set) => ({
  base: 48,
  targets: null,
  showHints: true,
  imeDetected: false,
  imeDismissed: false,
  setBase: (base) => set({ base: Math.max(MIN_BASE, Math.min(MAX_BASE, base)) }),
  shift: (direction) => set((s) => ({ base: Math.max(MIN_BASE, Math.min(MAX_BASE, s.base + 12 * direction)) })),
  setTargets: (targets) => set({ targets }),
  // Tắt bộ gõ thì bỏ luôn trạng thái đã đóng, để lần sau bật lại vẫn được nhắc.
  setImeDetected: (on) => set(on ? { imeDetected: true } : { imeDetected: false, imeDismissed: false }),
  dismissIme: () => set({ imeDismissed: true }),
  setShowHints: (showHints) => {
    try {
      localStorage.setItem(HINTS_KEY, showHints ? "1" : "0");
    } catch {
      /* localStorage bị chặn */
    }
    set({ showHints });
  },
}));

/** Đọc lựa chọn bật/tắt gợi ý đã lưu (gọi trong effect phía client để không lệch HTML máy chủ). */
export function loadHintPreference(): void {
  try {
    const v = localStorage.getItem(HINTS_KEY);
    if (v === "0" || v === "1") useKeyboardMapStore.setState({ showHints: v === "1" });
  } catch {
    /* bỏ qua */
  }
}

"use client";

import { Keyboard, TriangleAlert, X } from "lucide-react";
import { useEffect } from "react";
import { KEYBOARD_SPAN } from "@/lib/input/computerKeyboard";
import { letterName } from "@/lib/music/notes";
import { useKeyboardMapStore } from "@/lib/state/keyboardMapStore";

/**
 * Đồng bộ bố cục bàn phím máy tính với trang: `base` = nốt của phím Z (bố cục piano), `targets` = các làn (đàn tranh,
 * đàn nguyệt). Rời trang thì trả về bố cục piano.
 */
export function useKeyboardMapSync(base: number, targets: readonly number[] | null) {
  useEffect(() => {
    useKeyboardMapStore.getState().setBase(base);
  }, [base]);
  useEffect(() => {
    useKeyboardMapStore.getState().setTargets(targets);
  }, [targets]);
  useEffect(() => () => useKeyboardMapStore.getState().setTargets(null), []);
}

/**
 * Nút bật/tắt chữ phím máy tính trên phím đàn + cho biết bàn phím đang phủ dải nào.
 * `rangeHint = false`: không in dòng hướng dẫn cạnh nút (trang tự đặt `KeyHintsRange` ở chỗ khác cho gọn hàng nút).
 */
export function KeyHintsToggle({ rangeHint = true }: { rangeHint?: boolean } = {}) {
  const show = useKeyboardMapStore((s) => s.showHints);
  const ime = useKeyboardMapStore((s) => s.imeDetected);
  const imeDismissed = useKeyboardMapStore((s) => s.imeDismissed);
  const dismissIme = useKeyboardMapStore((s) => s.dismissIme);
  const setShow = useKeyboardMapStore((s) => s.setShowHints);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button
        onClick={() => setShow(!show)}
        aria-pressed={show}
        title="In chữ phím máy tính lên từng phím đàn"
        className={`toggle ${show ? "toggle-on" : ""}`}
      >
        <Keyboard className="size-4" aria-hidden />
        {show ? "Đang hiện phím máy tính" : "Hiện phím máy tính"}
      </button>
      {/*
        Lời nhắc tự tắt khi người dùng chuyển bộ gõ về chữ E (thấy phím [ hoặc ] về đúng code gốc), và có nút đóng
        cho trường hợp vẫn để tiếng Việt mà không muốn nhìn lời nhắc nữa (user báo 2026-09-20: "hiện lên xong cứ ở đó").
      */}
      {ime && !imeDismissed && (
        <span
          data-testid="key-hints-ime"
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900"
        >
          <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
          Bộ gõ tiếng Việt đang bật (Unikey, EVKey): nên chuyển sang chế độ gõ tiếng Anh (chữ E) cho chắc, nhất là hai phím [ và ].
          <button
            type="button"
            onClick={dismissIme}
            aria-label="Đóng lời nhắc bộ gõ tiếng Việt"
            className="-mr-1 shrink-0 rounded p-0.5 text-amber-900/70 transition hover:bg-amber-200 hover:text-amber-900"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </span>
      )}
      {rangeHint && <KeyHintsRange />}
    </span>
  );
}

/** Dòng hướng dẫn phím máy tính đang phủ dải nào (chỉ hiện khi đang bật chữ phím). */
export function KeyHintsRange({ className = "text-xs text-ink-muted" }: { className?: string }) {
  const show = useKeyboardMapStore((s) => s.showHints);
  const base = useKeyboardMapStore((s) => s.base);
  const lanes = useKeyboardMapStore((s) => s.targets);
  if (!show) return null;
  return (
    <span data-testid="key-hints-range" className={className}>
      {lanes
        ? "Mỗi phím chữ một dây, đọc từ trái sang phải: hàng Q rồi hàng A."
        : `Phím trắng: hàng chữ Q rồi A (đọc từ trái sang phải). Phím đen: hàng số, hoặc Shift + phím trắng. Đang phủ ${letterName(base)} đến ${letterName(base + KEYBOARD_SPAN - 1)}; mũi tên trái/phải để dời quãng tám.`}
    </span>
  );
}

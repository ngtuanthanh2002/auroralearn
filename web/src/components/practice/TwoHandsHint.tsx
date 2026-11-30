"use client";

import { Info, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useInputSourceStore } from "@/lib/state/inputSourceStore";

const DISMISS_KEY = "aurora.hint.two-hands";

/**
 * Khách hỏi 19.09.26: "dùng chuột thì nhấn được một bên thôi", muốn chơi được cả hai tay trên máy tính.
 * Chuột chỉ có MỘT con trỏ nên không bấm hai phím cùng lúc được; các cách sản phẩm đã có:
 * - bàn phím máy tính: bấm nhiều phím cùng lúc, phím trắng hàng Q (trầm) và A (cao), phím đen hàng số;
 * - chọn tay Phải / Trái: máy tự đệm tay còn lại (`autoNotes` trong LearnClient);
 * - chế độ Chờ nốt: hợp âm được chấp nhận khi đã bấm đủ các nốt, KHÔNG cần bấm cùng lúc (`WaitModeController`);
 * - màn hình cảm ứng: chạm nhiều ngón cùng lúc (PianoKeyboard xử lý từng pointerId).
 * Ẩn khi đã nối đàn MIDI (đàn thật bấm được nhiều phím).
 */
export function TwoHandsHint({ onPickHand, onWaitMode }: { onPickHand: (hand: "left" | "right") => void; onWaitMode: () => void }) {
  const midi = useInputSourceStore((s) => s.midiDevices);
  // Đã đóng thì không hiện lại (lưu trên máy). Đọc trong effect để HTML máy chủ và trình duyệt khớp nhau.
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(DISMISS_KEY) === "1") setDismissed(true); // eslint-disable-line react-hooks/set-state-in-effect
    } catch {
      /* localStorage bị chặn */
    }
  }, []);
  if (dismissed || (midi && midi.some((d) => d.state === "connected"))) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* bỏ qua */
    }
  };
  return (
    // Gọn một dòng, chi tiết thu vào <details>: bản cũ chiếm 4 dòng và đẩy bàn phím xuống dưới mép màn hình
    // (user gửi ảnh 2026-09-20).
    <div data-testid="two-hands-hint" className="flex gap-2 rounded-full border border-line bg-surface px-4 py-2.5 text-xs leading-relaxed text-ink">
      <Info className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
      <div className="min-w-0 flex-1">
        <p>
          <span className="font-semibold">Chơi hai tay trên máy tính:</span>{" "}
          <span className="text-ink-muted">
            dùng <strong className="font-semibold text-ink">bàn phím máy tính</strong> (bấm nhiều phím cùng lúc được), hoặc{" "}
          </span>
          <button onClick={() => onPickHand("right")} className="font-semibold text-brand underline underline-offset-2">
            chỉ tập tay phải
          </button>
          <span className="text-ink-muted"> / </span>
          <button onClick={() => onPickHand("left")} className="font-semibold text-brand underline underline-offset-2">
            tay trái
          </button>
          <span className="text-ink-muted">, hoặc </span>
          <button onClick={onWaitMode} className="font-semibold text-brand underline underline-offset-2">
            chế độ Chờ nốt
          </button>
          <span className="text-ink-muted">.</span>
        </p>
        <details className="mt-1 text-ink-muted">
          <summary className="cursor-pointer select-none text-brand">Vì sao và làm thế nào</summary>
          <p className="mt-1">
            Chuột chỉ có một con trỏ nên bấm được một phím mỗi lần. Trên bàn phím máy tính, tay trái đặt ở hàng chữ Q cho
            các nốt trầm, tay phải ở hàng chữ A cho các nốt cao, phím đen là hàng số; chữ phím in sẵn trên từng phím đàn.
            Chọn một tay thì máy tự đệm tay còn lại. Chế độ Chờ nốt chấp nhận bấm lần lượt từng nốt của hợp âm. Màn hình
            cảm ứng thì chạm nhiều ngón cùng lúc.
          </p>
        </details>
      </div>
      <button onClick={dismiss} aria-label="Đóng hướng dẫn chơi hai tay" className="ml-auto self-start rounded p-1 text-ink-muted hover:bg-surface-2 hover:text-ink">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

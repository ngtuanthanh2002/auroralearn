"use client";

import { useEffect, useState } from "react";
import { getPianoSampler } from "@/lib/audio/pianoSampler";
import { attachComputerKeyboard, resolveKey } from "@/lib/input/computerKeyboard";
import { getInputBus } from "@/lib/input/sharedBus";
import type { NoteInputEvent } from "@/lib/input/types";
import { loadHintPreference, useKeyboardMapStore } from "@/lib/state/keyboardMapStore";
import { usePianoStore } from "@/lib/state/pianoStore";

export interface PianoEngineOptions {
  computerKeyboard?: boolean;
  /** Phát âm thanh khi nhấn. Nguồn micro (đàn thật đang kêu) không bao giờ phát lại để tránh vọng tiếng. */
  sound?: boolean;
  onNote?: (event: NoteInputEvent) => void;
}

/**
 * Nối bus input → âm thanh → trạng thái UI. Âm thanh được khởi tạo ở thao tác đầu tiên của người dùng.
 */
export function usePianoEngine({ computerKeyboard = true, sound = true, onNote }: PianoEngineOptions = {}) {
  const [audioReady, setAudioReady] = useState(() => getPianoSampler().ready);
  const [audioLoading, setAudioLoading] = useState(false);
  /** Lỗi tải mẫu âm (mất mạng, trình duyệt chặn âm thanh): phải hiện ra, không chỉ ghi console. */
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    const sampler = getPianoSampler();
    if (sampler.ready) return;
    let busy = false;
    const detach = () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    // Mẫu âm về muộn (sau khi init đã báo lỗi) vẫn làm đàn kêu: cập nhật giao diện và thôi nghe thao tác.
    const offReady = sampler.onReady(() => {
      setAudioReady(true);
      setAudioError(null);
      detach();
    });
    // Không dùng `{ once: true }`: lần tải đầu hỏng (mạng yếu) thì lần chạm sau phải thử lại, không bắt tải lại trang.
    const unlock = () => {
      if (busy || sampler.ready) return;
      busy = true;
      setAudioLoading(true);
      setAudioError(null);
      sampler
        .init()
        // `init` không ném lỗi và luôn kết thúc trong thời gian có hạn; tải được mẫu nào là chơi được mẫu đó.
        .then((res) => {
          setAudioReady(sampler.ready);
          setAudioError(res.error);
        })
        .catch((err: unknown) => {
          console.error("Không khởi tạo được âm thanh", err);
          setAudioError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          busy = false;
          setAudioLoading(false);
          if (sampler.ready) detach();
        });
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      offReady();
      detach();
    };
  }, []);

  useEffect(() => {
    loadHintPreference();
  }, []);

  useEffect(() => {
    const bus = getInputBus();
    const sampler = getPianoSampler();
    const { press, release } = usePianoStore.getState();
    const unsubscribe = bus.subscribe((ev) => {
      const playSound = sound && ev.source !== "mic";
      if (ev.type === "noteon") {
        press(ev.midi, { source: ev.source, velocity: ev.velocity, hand: ev.hand, finger: ev.finger });
        if (playSound) sampler.noteOn(ev.midi, ev.velocity);
      } else {
        release(ev.midi);
        if (playSound) sampler.noteOff(ev.midi);
      }
      onNote?.(ev);
    });
    // Bố cục phím đọc từ store TẠI LÚC NHẤN: trang đổi nốt gốc / chuyển sang làn đàn dân tộc không cần gắn lại.
    const detachKeyboard = computerKeyboard
      ? attachComputerKeyboard(bus, {
          resolve: (code, shift) => {
            const map = useKeyboardMapStore.getState();
            return resolveKey(code, map.base, map.targets, shift);
          },
          onShift: (dir) => {
            if (!useKeyboardMapStore.getState().targets) useKeyboardMapStore.getState().shift(dir);
          },
          onImeState: (on) => useKeyboardMapStore.getState().setImeDetected(on),
        })
      : () => {};
    return () => {
      // Tháo bàn phím TRƯỚC khi hủy lắng nghe: tháo bàn phím phát noteoff cho các phím đang giữ, nếu đã hủy lắng nghe thì
      // store không nhận được và phím kẹt ở trạng thái đang nhấn (gặp 2026-09-19 ở trang Học cơ bản: onNote đổi sau mỗi
      // bước bài tập nên effect chạy lại giữa lúc nhấn và nhả phím).
      detachKeyboard();
      unsubscribe();
    };
  }, [computerKeyboard, sound, onNote]);

  return { audioReady, audioLoading, audioError };
}

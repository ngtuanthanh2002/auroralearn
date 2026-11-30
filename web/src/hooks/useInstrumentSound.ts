"use client";

import { useEffect } from "react";
import { getInstrumentSound } from "@/lib/audio/instrumentSampler";
import type { InstrumentId } from "@/lib/instruments/vietnamese";
import { getInputBus } from "@/lib/input/sharedBus";

/**
 * Phát tiếng đàn tranh / đàn nguyệt cho MỌI nốt vào bus (gảy bằng chuột, camera, MIDI, bàn phím máy tính).
 * Trước 2026-09-19 dây tự phát tiếng khi gảy rồi đẩy nốt vào bus, và `usePianoEngine` lại phát thêm tiếng piano cho cùng
 * nốt đó (hai tiếng chồng nhau), còn nốt từ camera thì chỉ có tiếng piano. Trang dùng hook này phải tắt tiếng piano
 * (`usePianoEngine({ sound: false })`). Nốt từ micro không phát lại để khỏi vọng tiếng (đàn thật đang kêu).
 */
export function useInstrumentSound(instrument: InstrumentId | null) {
  useEffect(() => {
    if (!instrument) return;
    const audio = getInstrumentSound(instrument);
    return getInputBus().subscribe((ev) => {
      if (ev.type !== "noteon" || ev.source === "mic") return;
      if (audio.ready) {
        audio.pluck(ev.midi, ev.velocity);
        return;
      }
      audio
        .init()
        .then(() => audio.pluck(ev.midi, ev.velocity))
        .catch((err: unknown) => console.warn("Không bật được tiếng nhạc cụ", err));
    });
  }, [instrument]);
}

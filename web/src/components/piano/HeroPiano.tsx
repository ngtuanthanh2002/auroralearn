"use client";

import { usePianoEngine } from "@/hooks/usePianoEngine";
import { PianoKeyboard } from "./PianoKeyboard";

export default function HeroPiano() {
  const { audioReady, audioLoading, audioError } = usePianoEngine();
  return (
    <div>
      <p className={audioError ? "text-xs text-rose-700" : "text-xs text-ink-muted"}>
        {audioError
          ? `Không bật được âm thanh: ${audioError}. Bạn vẫn xem và bấm phím được, thử lại khi mạng khỏe hơn.`
          : audioLoading
            ? "Đang tải âm thanh piano…"
            : audioReady
              ? "Âm thanh đã sẵn sàng"
              : "Âm thanh bật sau lần nhấn đầu tiên"}
      </p>
      {/* Khoảng trống phía trên phím dành cho nhãn nốt và hiệu ứng khi nhấn */}
      <div className="pt-20">
        <PianoKeyboard lowMidi={48} highMidi={76} height={180} />
      </div>
    </div>
  );
}

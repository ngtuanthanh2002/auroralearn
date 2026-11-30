"use client";

import { Mic, Piano } from "lucide-react";
import { useExternalInputs } from "@/hooks/useExternalInputs";

/** Nút kết nối đàn MIDI và micro (nốt từ hai nguồn này được chấm điểm như bấm phím). */
export function InputSourceButtons() {
  const { midiSupported, midiDevices, micOn, error, toggleMidi, toggleMic } = useExternalInputs();
  const connected = midiDevices?.filter((d) => d.state === "connected").length ?? 0;

  return (
    <>
      <button
        onClick={toggleMidi}
        disabled={!midiSupported}
        title={midiSupported ? "Kết nối đàn MIDI qua cổng USB hoặc cổng MIDI ảo" : "Trình duyệt không hỗ trợ Web MIDI"}
        className={`toggle disabled:cursor-not-allowed disabled:opacity-40 ${midiDevices ? "toggle-on" : ""}`}
      >
        <Piano className="size-4" aria-hidden />
        {midiDevices ? `MIDI (${connected} thiết bị)` : "Kết nối MIDI"}
      </button>
      <button
        onClick={toggleMic}
        className={`toggle ${micOn ? "toggle-on" : ""}`}
      >
        <Mic className="size-4" aria-hidden />
        {micOn ? "Micro đang nghe" : "Micro (đơn âm)"}
      </button>
      {midiDevices && connected === 0 && <span className="text-xs text-amber-700">Chưa thấy đàn MIDI nào đang cắm.</span>}
      {error && <span className="text-xs text-rose-700">{error}</span>}
    </>
  );
}

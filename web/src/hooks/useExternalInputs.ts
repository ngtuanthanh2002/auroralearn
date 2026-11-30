"use client";

import { useEffect } from "react";
import { connectMicPitch, type MicConnection } from "@/lib/input/micPitch";
import { getInputBus } from "@/lib/input/sharedBus";
import { connectWebMidi, isWebMidiSupported, type WebMidiConnection } from "@/lib/input/webMidi";
import { useInputSourceStore } from "@/lib/state/inputSourceStore";

/**
 * Kết nối nguồn nhập bên ngoài vào bus chung: đàn MIDI (Web MIDI API) và micro (nhận cao độ đơn âm).
 * Kết nối là MỘT bản dùng chung cho cả trang (thanh công cụ và khung camera cùng bấm được), nếu mỗi nơi tự mở kết nối
 * riêng thì một nốt sẽ vào bus hai lần. Ngắt kết nối khi nơi dùng cuối cùng rời trang.
 */
let midi: WebMidiConnection | null = null;
let mic: MicConnection | null = null;
let users = 0;
/** Đang chờ trình duyệt cấp quyền: bấm lần nữa lúc này sẽ mở hai kết nối. */
let midiPending = false;
let micPending = false;

function acquire(): () => void {
  users++;
  return () => {
    users--;
    if (users > 0) return;
    midi?.dispose();
    mic?.dispose();
    midi = null;
    mic = null;
    useInputSourceStore.setState({ midiDevices: null, micOn: false, error: null });
  };
}

async function toggleMidi() {
  if (midiPending) return;
  const set = useInputSourceStore.setState;
  set({ error: null });
  if (midi) {
    midi.dispose();
    midi = null;
    set({ midiDevices: null });
    return;
  }
  midiPending = true;
  try {
    const conn = await connectWebMidi(getInputBus(), (midiDevices) => set({ midiDevices }));
    if (users === 0) {
      // Người dùng rời trang trong lúc trình duyệt còn hỏi quyền: dọn dẹp đã chạy khi `midi` còn null, nên kết nối
      // vừa mở không còn ai dùng. Giữ lại thì nốt MIDI vẫn chảy vào bus ở trang khác.
      conn.dispose();
      return;
    }
    midi = conn;
    set({ midiDevices: conn.devices() });
  } catch (e) {
    set({ error: e instanceof Error ? `Không kết nối được MIDI: ${e.message}` : String(e) });
  } finally {
    midiPending = false;
  }
}

async function toggleMic() {
  if (micPending) return;
  const set = useInputSourceStore.setState;
  set({ error: null });
  if (mic) {
    mic.dispose();
    mic = null;
    set({ micOn: false });
    return;
  }
  micPending = true;
  try {
    const conn = await connectMicPitch(getInputBus());
    if (users === 0) {
      conn.dispose(); // như MIDI ở trên: không để micro mở mà không trang nào dùng
      return;
    }
    mic = conn;
    set({ micOn: true });
  } catch (e) {
    set({ error: e instanceof Error ? `Không mở được micro: ${e.message}` : String(e) });
  } finally {
    micPending = false;
  }
}

export function useExternalInputs() {
  useEffect(() => acquire(), []);
  const midiDevices = useInputSourceStore((s) => s.midiDevices);
  const micOn = useInputSourceStore((s) => s.micOn);
  const error = useInputSourceStore((s) => s.error);
  return { midiSupported: isWebMidiSupported(), midiDevices, micOn, error, toggleMidi, toggleMic };
}

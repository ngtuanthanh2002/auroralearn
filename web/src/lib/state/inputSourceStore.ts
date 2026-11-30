import { create } from "zustand";
import type { MidiDeviceInfo } from "@/lib/input/webMidi";

/**
 * Trạng thái kết nối nguồn nhập bên ngoài (đàn MIDI, micro), dùng chung giữa thanh công cụ và khung camera
 * (chế độ "Đàn thật" cần biết đã có đàn nào báo nốt chưa để hướng dẫn người chơi).
 */
interface InputSourceState {
  /** null = chưa bật MIDI. */
  midiDevices: MidiDeviceInfo[] | null;
  micOn: boolean;
  error: string | null;
}

export const useInputSourceStore = create<InputSourceState>()(() => ({ midiDevices: null, micOn: false, error: null }));

/** Số đàn MIDI đang cắm, null nếu chưa bật MIDI. */
export function connectedMidiCount(devices: MidiDeviceInfo[] | null): number | null {
  return devices ? devices.filter((d) => d.state === "connected").length : null;
}

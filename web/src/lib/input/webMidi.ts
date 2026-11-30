import type { InputBus } from "./inputBus";
import { nowSeconds } from "./types";

/**
 * Web MIDI API (chuẩn W3C). Safari không hỗ trợ - kiểm tra `isWebMidiSupported()` trước.
 * Status 0x9n = note on (velocity 0 được coi là note off), 0x8n = note off.
 */
export function isWebMidiSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.requestMIDIAccess === "function";
}

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}

export interface WebMidiConnection {
  devices: () => MidiDeviceInfo[];
  dispose: () => void;
}

export function parseMidiMessage(data: Uint8Array): { type: "noteon" | "noteoff"; midi: number; velocity: number } | null {
  if (data.length < 3) return null;
  const command = data[0] & 0xf0;
  const midi = data[1];
  const vel = data[2];
  if (command === 0x90 && vel > 0) return { type: "noteon", midi, velocity: vel / 127 };
  if (command === 0x80 || (command === 0x90 && vel === 0)) return { type: "noteoff", midi, velocity: 0 };
  return null;
}

export async function connectWebMidi(bus: InputBus, onDevicesChange?: (devices: MidiDeviceInfo[]) => void): Promise<WebMidiConnection> {
  if (!isWebMidiSupported()) throw new Error("Trình duyệt không hỗ trợ Web MIDI (Safari/iOS). Hãy dùng Chrome, Edge hoặc Firefox.");
  const access = await navigator.requestMIDIAccess();

  const handler = (event: MIDIMessageEvent) => {
    if (!event.data) return;
    const msg = parseMidiMessage(event.data);
    if (!msg) return;
    bus.emit({ ...msg, time: nowSeconds(), source: "midi" });
  };

  const bindAll = () => {
    access.inputs.forEach((input) => {
      input.onmidimessage = handler;
    });
  };

  const devices = (): MidiDeviceInfo[] => {
    const list: MidiDeviceInfo[] = [];
    access.inputs.forEach((input) =>
      list.push({ id: input.id, name: input.name ?? "MIDI", manufacturer: input.manufacturer ?? "", state: input.state }),
    );
    return list;
  };

  bindAll();
  access.onstatechange = () => {
    bindAll();
    onDevicesChange?.(devices());
    if (devices().every((d) => d.state !== "connected")) bus.releaseAll("midi");
  };

  return {
    devices,
    dispose: () => {
      access.onstatechange = null;
      access.inputs.forEach((input) => {
        input.onmidimessage = null;
      });
      bus.releaseAll("midi");
    },
  };
}

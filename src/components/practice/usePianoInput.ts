"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { midiFromKeyboard } from "@/lib/keymap";

export type NoteSource = "pointer" | "keyboard" | "midi";

export type MidiStatus =
  | { status: "idle" }
  | { status: "unsupported" }
  | { status: "denied" }
  | { status: "none" }
  | { status: "connected"; name: string };

/**
 * Nghe bàn phím máy tính (toàn trang) + đàn MIDI và gọi noteOn/noteOff.
 * Bàn phím ảo (chuột/cảm ứng) gọi trực tiếp noteOn/noteOff.
 */
export function usePianoInput(
  noteOn: (midi: number, source: NoteSource, time: number, velocity?: number) => void,
  noteOff: (midi: number) => void,
) {
  const onRef = useRef(noteOn);
  const offRef = useRef(noteOff);
  useEffect(() => {
    onRef.current = noteOn;
    offRef.current = noteOff;
  });

  // Bàn phím máy tính
  useEffect(() => {
    const held = new Map<string, number>();
    const isTyping = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
    };
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const midi = midiFromKeyboard(e.code, e.shiftKey);
      if (midi === null) return;
      e.preventDefault();
      if (e.repeat || held.has(e.code)) return;
      held.set(e.code, midi);
      onRef.current(midi, "keyboard", e.timeStamp / 1000);
    };
    const up = (e: KeyboardEvent) => {
      const midi = held.get(e.code);
      if (midi === undefined) return;
      held.delete(e.code);
      offRef.current(midi);
    };
    const releaseAll = () => {
      held.forEach((m) => offRef.current(m));
      held.clear();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", releaseAll);
      releaseAll();
    };
  }, []);

  // MIDI: chỉ xin quyền khi người dùng bấm nút
  const [midi, setMidi] = useState<MidiStatus>({ status: "idle" });
  const accessRef = useRef<MIDIAccess | null>(null);

  const connectMidi = useCallback(async () => {
    const nav = navigator as Navigator & { requestMIDIAccess?: Navigator["requestMIDIAccess"] };
    if (typeof nav.requestMIDIAccess !== "function") {
      setMidi({ status: "unsupported" });
      return;
    }
    try {
      const access = await nav.requestMIDIAccess();
      accessRef.current = access;
      const bind = () => {
        const names: string[] = [];
        access.inputs.forEach((input) => {
          input.onmidimessage = (ev) => {
            if (!ev.data || ev.data.length < 3) return;
            const [st, d1, d2] = ev.data;
            const cmd = st & 0xf0;
            if (cmd === 0x90 && d2 > 0) onRef.current(d1, "midi", ev.timeStamp / 1000, d2 / 127);
            else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) offRef.current(d1);
          };
          names.push(input.name || "Đàn MIDI");
        });
        setMidi(names.length ? { status: "connected", name: names[0] } : { status: "none" });
      };
      bind();
      access.onstatechange = bind;
    } catch {
      setMidi({ status: "denied" });
    }
  }, []);

  useEffect(
    () => () => {
      const access = accessRef.current;
      if (!access) return;
      access.onstatechange = null;
      access.inputs.forEach((i) => (i.onmidimessage = null));
    },
    [],
  );

  return { midi, connectMidi };
}

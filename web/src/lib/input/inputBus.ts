import type { NoteInputEvent, NoteInputListener } from "./types";

/**
 * Bus sự kiện nốt dùng chung cho mọi nguồn input (chuột, bàn phím, MIDI, micro, camera).
 * Giữ trạng thái phím đang nhấn theo từng nguồn để tránh noteon lặp / noteoff lạc.
 */
export class InputBus {
  private listeners = new Set<NoteInputListener>();
  private held = new Map<string, NoteInputEvent>();

  subscribe(listener: NoteInputListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: NoteInputEvent): void {
    const key = `${event.source}:${event.midi}`;
    if (event.type === "noteon") {
      if (this.held.has(key)) return;
      this.held.set(key, event);
    } else {
      if (!this.held.has(key)) return;
      this.held.delete(key);
    }
    this.notify(event);
  }

  /** Nhả toàn bộ phím của một nguồn (ví dụ khi mất kết nối MIDI hoặc tắt camera). */
  releaseAll(source?: NoteInputEvent["source"], time = performance.now() / 1000): void {
    for (const [key, ev] of [...this.held]) {
      if (source && ev.source !== source) continue;
      this.held.delete(key);
      const off: NoteInputEvent = { ...ev, type: "noteoff", velocity: 0, time };
      this.notify(off);
    }
  }

  /** Một listener lỗi (ví dụ âm thanh) không được chặn các listener khác (hiển thị phím, chấm điểm). */
  private notify(event: NoteInputEvent): void {
    // Chỉ dùng cho công cụ đo: nếu test gắn sẵn mảng `window.__PIANOAI_NOTE_LOG__` thì ghi lại mọi sự kiện nốt.
    // Người dùng thường không có mảng này nên không tốn gì.
    const log = (globalThis as { __PIANOAI_NOTE_LOG__?: NoteInputEvent[] }).__PIANOAI_NOTE_LOG__;
    if (Array.isArray(log)) log.push({ ...event });
    for (const l of this.listeners) {
      try {
        l(event);
      } catch (err) {
        console.error("InputBus: listener lỗi khi xử lý nốt", err);
      }
    }
  }

  heldMidis(): number[] {
    return [...new Set([...this.held.values()].map((e) => e.midi))];
  }
}

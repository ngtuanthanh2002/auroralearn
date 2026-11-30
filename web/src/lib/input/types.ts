import type { Finger, Hand } from "@/lib/song/types";

export type InputSource = "pointer" | "keyboard" | "midi" | "mic" | "camera";

export interface NoteInputEvent {
  type: "noteon" | "noteoff";
  midi: number;
  /** 0..1 */
  velocity: number;
  /** Giây, theo `performance.now() / 1000` tại thời điểm nhận sự kiện. */
  time: number;
  source: InputSource;
  /** Chỉ có khi nguồn là camera hoặc đã gán ngón từ camera. */
  hand?: Hand;
  finger?: Finger;
  /**
   * Nốt do "hợp âm một chạm" tự phát (trang Học bài, chế độ Chờ nốt), không phải người chơi tự nhấn: vẫn kêu và qua
   * nhóm nốt đang chờ, nhưng KHÔNG tính vào số nốt đúng.
   */
  assisted?: boolean;
}

export type NoteInputListener = (event: NoteInputEvent) => void;

export function nowSeconds(): number {
  return performance.now() / 1000;
}

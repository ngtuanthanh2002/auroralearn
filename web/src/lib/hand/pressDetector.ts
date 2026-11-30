import type { Finger, Hand } from "@/lib/song/types";
import { FINGER_JOINTS, FINGERS, type Landmark3 } from "./landmarks";

/**
 * Phát hiện "nhấn phím" chỉ bằng camera (chế độ ② bàn phím giấy/mặt bàn và ③ trên không).
 *
 * Camera 2D không đo được tiếp xúc thật → dùng đặc trưng chuyển động:
 * - Toạ độ dọc của đầu ngón TƯƠNG ĐỐI với khớp gốc ngón (MCP) → loại bỏ chuyển động của cả bàn tay.
 * - Nhấn = đầu ngón đi xuống với vận tốc > `downVelocity` rồi dừng lại (|v| < `stopVelocity`).
 * - Nhả = đầu ngón nâng lên quá `releaseDistance` so với vị trí lúc nhấn.
 * Toạ độ ảnh chuẩn hoá: y tăng khi đi xuống. Mọi ngưỡng là GIÁ TRỊ KHỞI ĐIỂM - phải tinh chỉnh bằng dữ liệu có nhãn
 * (quay video đồng thời ghi MIDI thật ở chế độ ①) và đo precision/recall trước khi công bố độ chính xác.
 */
export interface PressDetectorParams {
  /** Đơn vị: chiều cao ảnh / giây. */
  downVelocity: number;
  stopVelocity: number;
  /** Đơn vị: chiều cao ảnh. */
  releaseDistance: number;
  /** Quãng đi xuống tối thiểu trong pha nhấn. */
  minTravel: number;
  /** Thời gian chặn nhấn lặp (giây). */
  refractory: number;
  /** Cửa sổ tối đa (giây) giữa lúc bắt đầu đi xuống và lúc dừng. */
  maxStrokeDuration: number;
}

/**
 * Chỉnh 2026-09-14 trên bản ghi landmark từ video piano thật (khoảng 16 khung hình/giây, landmark qua PRESS_ONE_EURO):
 * downVelocity 0.35 → 0.25, minTravel 0.012 → 0.008. Vẫn là giá trị khởi điểm cho webcam người dùng.
 */
export const DEFAULT_PRESS_PARAMS: PressDetectorParams = {
  downVelocity: 0.25,
  stopVelocity: 0.08,
  releaseDistance: 0.025,
  minTravel: 0.008,
  refractory: 0.08,
  maxStrokeDuration: 0.35,
};

export interface PressEvent {
  type: "press" | "release";
  hand: Hand;
  finger: Finger;
  time: number;
  /** Toạ độ ảnh của đầu ngón tại thời điểm sự kiện. */
  tip: { x: number; y: number };
}

type Phase = "idle" | "descending" | "pressed";

interface FingerState {
  phase: Phase;
  prevRel: number | null;
  prevTime: number;
  strokeStartRel: number;
  strokeStartTime: number;
  pressedRel: number;
  lastPressTime: number;
}

function newState(): FingerState {
  return { phase: "idle", prevRel: null, prevTime: 0, strokeStartRel: 0, strokeStartTime: 0, pressedRel: 0, lastPressTime: -Infinity };
}

export class PressDetector {
  private states = new Map<string, FingerState>();

  constructor(private params: PressDetectorParams = DEFAULT_PRESS_PARAMS) {}

  setParams(params: PressDetectorParams): void {
    this.params = params;
  }

  /** Tay biến mất khỏi khung hình → nhả mọi ngón đang nhấn. */
  lostHand(hand: Hand, time: number): PressEvent[] {
    const events: PressEvent[] = [];
    for (const finger of FINGERS) {
      const key = `${hand}:${finger}`;
      const s = this.states.get(key);
      if (s?.phase === "pressed") events.push({ type: "release", hand, finger, time, tip: { x: NaN, y: NaN } });
      this.states.delete(key);
    }
    return events;
  }

  /** @param landmarks 21 landmark ĐÃ LỌC NHIỄU của một bàn tay. @param time giây. */
  update(hand: Hand, landmarks: readonly Landmark3[], time: number): PressEvent[] {
    const p = this.params;
    const events: PressEvent[] = [];
    for (const finger of FINGERS) {
      const key = `${hand}:${finger}`;
      let s = this.states.get(key);
      if (!s) {
        s = newState();
        this.states.set(key, s);
      }
      const joints = FINGER_JOINTS[finger];
      const tip = landmarks[joints.tip];
      const rel = tip.y - landmarks[joints.base].y;

      if (s.prevRel === null || time <= s.prevTime) {
        s.prevRel = rel;
        s.prevTime = time;
        continue;
      }
      const v = (rel - s.prevRel) / (time - s.prevTime);

      switch (s.phase) {
        case "idle":
          if (v > p.downVelocity && time - s.lastPressTime > p.refractory) {
            s.phase = "descending";
            s.strokeStartRel = s.prevRel;
            s.strokeStartTime = s.prevTime;
          }
          break;
        case "descending":
          if (time - s.strokeStartTime > p.maxStrokeDuration) {
            s.phase = "idle";
          } else if (v < -p.stopVelocity) {
            // Đổi hướng đi lên trước khi dừng → không phải nhấn.
            s.phase = "idle";
          } else if (Math.abs(v) < p.stopVelocity) {
            if (rel - s.strokeStartRel >= p.minTravel) {
              s.phase = "pressed";
              s.pressedRel = rel;
              s.lastPressTime = time;
              events.push({ type: "press", hand, finger, time, tip: { x: tip.x, y: tip.y } });
            } else {
              s.phase = "idle";
            }
          }
          break;
        case "pressed":
          if (s.pressedRel - rel > p.releaseDistance) {
            s.phase = "idle";
            events.push({ type: "release", hand, finger, time, tip: { x: tip.x, y: tip.y } });
          } else if (rel > s.pressedRel) {
            s.pressedRel = rel;
          }
          break;
      }
      s.prevRel = rel;
      s.prevTime = time;
    }
    return events;
  }
}

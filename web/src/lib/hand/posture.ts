import type { Finger, Hand } from "@/lib/song/types";
import { FINGERS, jointAngleDeg, LM, type Landmark3 } from "./landmarks";

/**
 * Nhận xét tư thế tay từ landmark 2D của MediaPipe.
 *
 * Giới hạn đã biết:
 * - Toạ độ chuẩn hoá x chia theo chiều rộng, y chia theo chiều cao ảnh → PHẢI nhân x với tỉ lệ khung (w/h) trước khi đo góc.
 * - Góc đo trên mặt phẳng ảnh bị ảnh hưởng bởi góc đặt camera; chỉ dùng z của MediaPipe như độ sâu tương đối [CẦN VERIFY thang đo z].
 * - Ngưỡng là GIÁ TRỊ KHỞI ĐIỂM, cần giáo viên piano thẩm định và tinh chỉnh bằng dữ liệu thật.
 */

export interface PostureParams {
  /** Góc khớp giữa (PIP) lớn hơn ngưỡng này (độ) = ngón đang duỗi thẳng. */
  flatFingerAngle: number;
  /** Số frame gần nhất dùng để biểu quyết. */
  windowFrames: number;
  /** Tỉ lệ frame vi phạm tối thiểu trong cửa sổ để báo lỗi (chống nhấp nháy). */
  minViolationRatio: number;
}

export const DEFAULT_POSTURE_PARAMS: PostureParams = {
  flatFingerAngle: 165,
  windowFrames: 20,
  minViolationRatio: 0.7,
};

const PIP_CHAIN: Record<Exclude<Finger, 1>, [number, number, number]> = {
  2: [LM.INDEX_MCP, LM.INDEX_PIP, LM.INDEX_DIP],
  3: [LM.MIDDLE_MCP, LM.MIDDLE_PIP, LM.MIDDLE_DIP],
  4: [LM.RING_MCP, LM.RING_PIP, LM.RING_DIP],
  5: [LM.PINKY_MCP, LM.PINKY_PIP, LM.PINKY_DIP],
};

/** Góc tại khớp PIP của ngón 2–5 (độ), đã hiệu chỉnh tỉ lệ khung hình. */
export function pipAngles(landmarks: readonly Landmark3[], aspect: number): Record<Exclude<Finger, 1>, number> {
  const p = (i: number): Landmark3 => ({ x: landmarks[i].x * aspect, y: landmarks[i].y, z: landmarks[i].z * aspect });
  const out = {} as Record<Exclude<Finger, 1>, number>;
  for (const f of [2, 3, 4, 5] as const) {
    const [a, b, c] = PIP_CHAIN[f];
    out[f] = jointAngleDeg(p(a), p(b), p(c));
  }
  return out;
}

export interface PostureIssue {
  hand: Hand;
  finger: Finger;
  kind: "flat-finger";
  message: string;
}

export class PostureMonitor {
  private history = new Map<string, boolean[]>();

  constructor(private params: PostureParams = DEFAULT_POSTURE_PARAMS) {}

  reset(): void {
    this.history.clear();
  }

  /** Cập nhật một frame cho một bàn tay; trả về các lỗi đang tồn tại (sau biểu quyết). */
  update(hand: Hand, landmarks: readonly Landmark3[], aspect: number): PostureIssue[] {
    const angles = pipAngles(landmarks, aspect);
    const issues: PostureIssue[] = [];
    for (const f of FINGERS) {
      if (f === 1) continue;
      const key = `${hand}:${f}`;
      const hist = this.history.get(key) ?? [];
      hist.push(angles[f] > this.params.flatFingerAngle);
      if (hist.length > this.params.windowFrames) hist.shift();
      this.history.set(key, hist);
      if (hist.length < this.params.windowFrames) continue;
      const ratio = hist.filter(Boolean).length / hist.length;
      if (ratio >= this.params.minViolationRatio) {
        issues.push({
          hand,
          finger: f,
          kind: "flat-finger",
          message: `Tay ${hand === "left" ? "trái" : "phải"}, ngón ${f} đang duỗi thẳng - hãy giữ các ngón cong tự nhiên như ôm quả bóng.`,
        });
      }
    }
    return issues;
  }
}

/**
 * Gộp lỗi tư thế thành MỘT dòng mỗi tay (ví dụ "Tay trái: ngón 4, 5 đang duỗi thẳng ..."). Trước 2026-09-19 mỗi ngón một
 * khung nhắc, trên điện thoại hai ba khung che gần hết video (ảnh khách gửi).
 */
export function summarizePosture(issues: readonly PostureIssue[]): { hand: Hand; message: string }[] {
  const byHand = new Map<Hand, Finger[]>();
  for (const i of issues) {
    const list = byHand.get(i.hand) ?? [];
    if (!list.includes(i.finger)) list.push(i.finger);
    byHand.set(i.hand, list);
  }
  return (["left", "right"] as const)
    .filter((h) => byHand.has(h))
    .map((hand) => {
      const fingers = byHand.get(hand)!.sort((a, b) => a - b);
      return {
        hand,
        message: `Tay ${hand === "left" ? "trái" : "phải"}: ngón ${fingers.join(", ")} đang duỗi thẳng, hãy giữ các ngón cong tự nhiên.`,
      };
    });
}

export interface FingeringStat {
  compared: number;
  matched: number;
  /** Các cặp (gợi ý → thực tế) sai nhiều nhất. */
  topMismatches: { suggested: Finger; detected: Finger; count: number }[];
}

/** So ngón gợi ý với ngón camera nhận được (chỉ tính nốt có đủ cả hai thông tin). */
export function compareFingering(events: readonly { suggestedFinger: Finger | null; detectedFinger: Finger | null }[]): FingeringStat {
  let compared = 0;
  let matched = 0;
  const mism = new Map<string, number>();
  for (const e of events) {
    if (!e.suggestedFinger || !e.detectedFinger) continue;
    compared++;
    if (e.suggestedFinger === e.detectedFinger) matched++;
    else {
      const k = `${e.suggestedFinger}>${e.detectedFinger}`;
      mism.set(k, (mism.get(k) ?? 0) + 1);
    }
  }
  const topMismatches = [...mism.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k, count]) => {
      const [s, d] = k.split(">").map(Number) as [Finger, Finger];
      return { suggested: s, detected: d, count };
    });
  return { compared, matched, topMismatches };
}

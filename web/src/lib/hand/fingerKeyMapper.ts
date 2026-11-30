import { hitTestKey, type KeyboardLayout } from "@/lib/music/notes";
import type { Finger, Hand } from "@/lib/song/types";
import { applyHomography, type Homography } from "./homography";
import { FINGER_JOINTS, FINGERS, type Landmark3 } from "./landmarks";

/**
 * Ánh xạ đầu ngón tay (toạ độ ảnh chuẩn hoá 0..1 từ MediaPipe) → vị trí trên mặt phẳng bàn phím → phím.
 * Homography biến toạ độ ảnh chuẩn hoá thành (x: đơn vị phím trắng, y: 0 = mép trong/phía phím đen, 1 = mép ngoài).
 */
export interface FingertipOnKeyboard {
  hand: Hand;
  finger: Finger;
  /** Toạ độ ảnh chuẩn hoá. */
  image: { x: number; y: number };
  /** Toạ độ trên mặt phẳng bàn phím. */
  plane: { x: number; y: number };
  /** Phím dưới đầu ngón, null nếu ngoài bàn phím. */
  midi: number | null;
}

export interface TrackedHand {
  hand: Hand;
  score: number;
  landmarks: Landmark3[];
}

/**
 * MediaPipe gán nhãn tay dựa trên ảnh đầu vào; nếu ảnh hiển thị/đầu vào bị lật gương thì nhãn trái/phải đảo.
 * `mirrored` phải khớp với việc có lật khung hình trước khi đưa vào detector hay không. [CẦN VERIFY bằng thử thực tế]
 */
export function normalizeHandedness(categoryName: string, mirrored: boolean): Hand {
  const isLeft = categoryName.toLowerCase() === "left";
  return isLeft !== mirrored ? "left" : "right";
}

/**
 * Gán nhãn tay cho các bàn tay MediaPipe trả về trong một khung hình.
 * - Hai tay: theo vị trí cổ tay trên ảnh GỐC (chưa lật). Với webcam đặt phía trước người chơi, tay phải của người
 *   chơi nằm bên TRÁI ảnh gốc. Cách này ổn định hơn nhãn của model khi hai bàn tay đặt cạnh nhau trên phím
 *   (tài liệu tasks-vision không mô tả quy ước nhãn khi ảnh lật gương).
 * - Một tay: dùng nhãn model.
 * - `swap`: đảo kết quả (camera đặt phía sau/đối diện người chơi, hoặc nhãn một tay bị ngược).
 */
export function resolveHandLabels(wristX: readonly number[], categoryNames: readonly string[], swap: boolean): Hand[] {
  let out: Hand[];
  if (wristX.length === 2 && Math.abs(wristX[0] - wristX[1]) > 0.02) {
    out = wristX[0] < wristX[1] ? ["right", "left"] : ["left", "right"];
  } else {
    out = categoryNames.map((c) => normalizeHandedness(c, false));
  }
  return swap ? out.map((h) => (h === "left" ? "right" : "left")) : out;
}

/**
 * Giữ nhãn trái/phải ổn định giữa các khung hình khi chỉ thấy MỘT bàn tay.
 *
 * Nhãn của MediaPipe cho một bàn tay có thể lật qua lại khi ảnh ngược sáng hoặc bàn tay nghiêng, mỗi lần lật là một lần
 * đổi khóa `tay:ngón` nên phím đang nhấn bị nhả rồi ngón mới phải "nhấc lên quá vạch" mới nhấn lại được - nghe như
 * camera loạn (khách báo 2026-09-19). Chỉ đổi nhãn sau `frames` khung liên tiếp cùng cho ra nhãn mới.
 * Hai tay thì không cần: nhãn lấy theo vị trí cổ tay, đã ổn định.
 *
 * Chuyển từ HAI tay xuống MỘT tay (một tay ra khỏi khung): tay còn lại giữ nhãn của bàn tay có cổ tay GẦN NHẤT ở khung
 * trước. Trước đây lấy nhãn của tay đứng cuối danh sách MediaPipe trả về, nên khoảng một nửa số lần tay còn lại bị gán
 * nhầm nhãn trong 3 khung: phím đang giữ bị nhả và ngón phải nhấc lên quá vạch mới nhấn lại được.
 */
export class SingleHandLabelStabilizer {
  private current: Hand | null = null;
  private candidate: Hand | null = null;
  private count = 0;
  /** Nhãn và vị trí cổ tay (x ảnh gốc) của các tay ở khung trước, chỉ giữ khi khung trước có từ hai tay. */
  private lastMany: { hand: Hand; x: number }[] = [];

  constructor(private readonly frames = 3) {}

  /**
   * @param labels nhãn vừa tính cho khung này; trả về danh sách nhãn đã ổn định.
   * @param wristX x cổ tay của từng tay (cùng thứ tự với `labels`), dùng khi chuyển từ hai tay xuống một tay.
   */
  stabilize(labels: readonly Hand[], wristX?: readonly number[]): Hand[] {
    if (labels.length !== 1) {
      // Không thấy tay nào, hoặc thấy hai tay: bỏ trạng thái để lần sau bắt đầu lại từ nhãn mới.
      this.current = null;
      this.candidate = null;
      this.count = 0;
      this.lastMany =
        labels.length >= 2 && wristX && wristX.length === labels.length
          ? labels.map((hand, i) => ({ hand, x: wristX[i] }))
          : [];
      return [...labels];
    }
    const next = labels[0];
    if (this.current === null && this.lastMany.length > 0 && wristX && wristX.length === 1) {
      const x = wristX[0];
      const nearest = this.lastMany.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
      this.lastMany = [];
      this.current = nearest.hand;
      this.candidate = null;
      this.count = 0;
      return [this.current];
    }
    this.lastMany = [];
    if (this.current === null) {
      this.current = next;
      this.candidate = null;
      this.count = 0;
      return [next];
    }
    if (next === this.current) {
      this.candidate = null;
      this.count = 0;
      return [this.current];
    }
    if (this.candidate === next) this.count++;
    else {
      this.candidate = next;
      this.count = 1;
    }
    if (this.count >= this.frames) {
      this.current = next;
      this.candidate = null;
      this.count = 0;
    }
    return [this.current];
  }

  reset(): void {
    this.current = null;
    this.candidate = null;
    this.count = 0;
    this.lastMany = [];
  }
}

export function mapFingertips(hands: readonly TrackedHand[], H: Homography, layout: KeyboardLayout): FingertipOnKeyboard[] {
  const out: FingertipOnKeyboard[] = [];
  for (const h of hands) {
    for (const finger of FINGERS) {
      const tip = h.landmarks[FINGER_JOINTS[finger].tip];
      const plane = applyHomography(H, tip);
      const midi = Number.isFinite(plane.x) ? hitTestKey(layout, plane.x, plane.y) : null;
      out.push({ hand: h.hand, finger, image: { x: tip.x, y: tip.y }, plane, midi });
    }
  }
  return out;
}

/**
 * Chế độ ① (đàn thật + MIDI/micro): biết nốt nào vừa nhấn, tìm ngón nào nhấn.
 * Chọn đầu ngón có khoảng cách ngang (theo đơn vị phím trắng) tới tâm phím nhỏ nhất, trong ngưỡng `maxDistance`.
 */
export function attributeFinger(
  midi: number,
  fingertips: readonly FingertipOnKeyboard[],
  layout: KeyboardLayout,
  maxDistance = 0.75,
): FingertipOnKeyboard | null {
  const key = layout.keys.find((k) => k.midi === midi);
  if (!key) return null;
  const center = key.x + key.width / 2;
  let best: FingertipOnKeyboard | null = null;
  let bestDist = Infinity;
  for (const f of fingertips) {
    if (!Number.isFinite(f.plane.x)) continue;
    // Đầu ngón phải nằm trong chiều sâu phím (có dung sai) mới được tính.
    if (f.plane.y < -0.25 || f.plane.y > 1.25) continue;
    const d = Math.abs(f.plane.x - center);
    if (d < bestDist) {
      bestDist = d;
      best = f;
    }
  }
  return bestDist <= maxDistance ? best : null;
}

/**
 * Nhận KỸ THUẬT tay trái của đàn tranh / đàn nguyệt từ đường cao độ nghe qua micro: rung, nhấn lên, nhấn xuống.
 *
 * Nguồn mô tả kỹ thuật (đọc 2026-09-19):
 * - Rung: "dùng một, hai hoặc ba ngón tay trái rung nhẹ trên sợi dây đàn (bên trái hàng nhạn đàn)", tạo "hiệu quả rung
 *   động dạng sóng có quy luật" (Wikipedia tiếng Việt, bài Đàn tranh) -> cao độ dao động quanh một giá trị.
 * - Nhấn lên: "đàn một cung nhạc rồi tay trái nhấn dây lên cao"; nhấn xuống: "lấy tay trái nhấn dây xuống trước, đàn
 *   một cung nhạc rồi bỏ tay trái ra" (lopnhacnuhong.com) -> cao độ đi lên / đi xuống trong lúc nốt đang ngân.
 *
 * File này KHÔNG import gì để bộ đo (tools/mic-eval/technique_eval.mjs) chạy thẳng bằng Node trên cùng mã với sản phẩm.
 * Ngưỡng mặc định CHỌN BẰNG PHÉP ĐO (xem DEFAULT_TECHNIQUE_PARAMS), không phỏng đoán.
 */

export type Technique = "thuong" | "rung" | "nhan-len" | "nhan-xuong";

export const TECHNIQUE_LABELS: Record<Technique, string> = {
  thuong: "gảy thường",
  rung: "rung",
  "nhan-len": "nhấn lên",
  "nhan-xuong": "nhấn xuống",
};

/** Một khung phân tích: thời điểm (giây) và cao độ thực (số MIDI có phần lẻ), chỉ gồm khung có cao độ đủ rõ. */
export interface PitchFrame {
  t: number;
  midi: number;
}

export interface TechniqueFeatures {
  /** Số khung có cao độ. */
  frames: number;
  /** Độ dài đoạn có cao độ (giây). */
  duration: number;
  /** Cao độ cuối trừ cao độ đầu (nửa cung, trung vị đầu / cuối). Dương = đi lên. */
  bend: number;
  /** Nửa biên độ dao động quanh đường trung bình trượt (nửa cung, (p90 - p10) / 2). */
  vibratoExtent: number;
  /** Số chu kỳ dao động (nửa số lần đổi dấu). */
  vibratoCycles: number;
  /** Tần số dao động (Hz). */
  vibratoHz: number;
}

export interface TechniqueParams {
  /** Nhấn: |bend| tối thiểu (nửa cung). */
  minBend: number;
  /** Rung: nửa biên độ tối thiểu (nửa cung). */
  vibratoMinExtent: number;
  /** Rung: số chu kỳ tối thiểu. */
  vibratoMinCycles: number;
  vibratoMinHz: number;
  vibratoMaxHz: number;
  /** Đoạn quá ngắn (giây) thì không xét kỹ thuật (coi là gảy thường). */
  minDuration: number;
}

/**
 * CHỌN BẰNG PHÉP ĐO (2026-09-19, `tools/mic-eval/technique_eval.mjs`): dữ liệu Guzheng_Tech99 (CC BY-NC-ND 4.0, chỉ đo
 * nội bộ), chỉ nốt đơn âm. Chọn trên train + validation (89 bản ghi: rung 1624, nhấn lên 552, nhấn xuống 185 nốt), báo
 * trên test chưa dùng để chọn (10 bản ghi: rung 198, nhấn lên 59, nhấn xuống 14 nốt). Guzheng cùng họ đàn tranh nhưng
 * KHÔNG phải đàn Việt -> số tham khảo.
 *
 * Khi biết sẵn ranh giới nốt (lấy theo nhãn):     rung P 0.577 R 0.641 F 0.608 | nhấn lên P 0.660 R 0.525 F 0.585 |
 *                                                  nhấn xuống P 0.381 R 0.571 F 0.457
 * Từ đầu tới cuối (web tự tách nốt, xem Segmenter): rung F 0.441 | nhấn lên P 0.654 R 0.288 F 0.400 | nhấn xuống F 0.476
 * Mốc xáo nhãn: rung F 0.172, nhấn lên 0.034, nhấn xuống 0.
 * -> Có tác dụng thật nhưng CHƯA đủ tin cậy để chấm điểm: sản phẩm chỉ hiện làm nhận xét tham khảo.
 */
export const DEFAULT_TECHNIQUE_PARAMS: TechniqueParams = {
  minBend: 0.6,
  vibratoMinExtent: 0.06,
  vibratoMinCycles: 1,
  vibratoMinHz: 1,
  vibratoMaxHz: 14,
  minDuration: 0.05,
};

/** Bỏ qua đoạn đầu nốt (giây): tiếng gảy làm cao độ vọt / trượt trong vài chục ms đầu. */
export const ATTACK_SKIP_SEC = 0.04;
/** Cao độ đầu / cuối nốt = trung vị của phần đầu / phần cuối, tính theo TỈ LỆ độ dài nốt (nốt dài ngắn khác nhau). */
const HEAD_FRACTION = 0.25;
const TAIL_FRACTION = 0.3;
/** Cửa sổ trung bình trượt để tách dao động khỏi xu hướng (giây). */
const TREND_SEC = 0.25;

function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function quantile(values: number[], q: number): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/**
 * Đặc trưng của một nốt. Khung lệch quá 1 quãng tám khỏi trung vị bị bỏ (lỗi quãng tám của bộ dò cao độ).
 */
export function techniqueFeatures(input: readonly PitchFrame[]): TechniqueFeatures {
  const center = median(input.map((f) => f.midi));
  const startT = input.length ? input[0].t : 0;
  const frames = input.filter((f) => Math.abs(f.midi - center) <= 6 && f.t - startT >= ATTACK_SKIP_SEC);
  const empty: TechniqueFeatures = { frames: frames.length, duration: 0, bend: 0, vibratoExtent: 0, vibratoCycles: 0, vibratoHz: 0 };
  if (frames.length < 3) return empty;
  const t0 = frames[0].t;
  const t1 = frames[frames.length - 1].t;
  const duration = t1 - t0;
  if (duration <= 0) return empty;

  const head = frames.filter((f) => f.t - t0 <= duration * HEAD_FRACTION).map((f) => f.midi);
  const tail = frames.filter((f) => t1 - f.t <= duration * TAIL_FRACTION).map((f) => f.midi);
  const bend = median(tail) - median(head);

  // Dao động: trừ trung bình trượt (xu hướng, gồm cả nhấn) rồi đo biên độ và số lần đổi dấu.
  const residual: number[] = [];
  for (let i = 0; i < frames.length; i++) {
    let sum = 0;
    let n = 0;
    for (let j = i; j >= 0 && frames[i].t - frames[j].t <= TREND_SEC / 2; j--) {
      sum += frames[j].midi;
      n++;
    }
    for (let j = i + 1; j < frames.length && frames[j].t - frames[i].t <= TREND_SEC / 2; j++) {
      sum += frames[j].midi;
      n++;
    }
    residual.push(frames[i].midi - sum / n);
  }
  const vibratoExtent = (quantile(residual, 0.9) - quantile(residual, 0.1)) / 2;
  // Đổi dấu có vùng trễ (bỏ dao động nhỏ hơn 1/3 biên độ) để nhiễu không bị đếm thành chu kỳ.
  const deadband = Math.max(0.02, vibratoExtent / 3);
  let sign = 0;
  let changes = 0;
  for (const r of residual) {
    const s = r > deadband ? 1 : r < -deadband ? -1 : 0;
    if (s !== 0 && s !== sign) {
      if (sign !== 0) changes++;
      sign = s;
    }
  }
  const vibratoCycles = changes / 2;
  return { frames: frames.length, duration, bend, vibratoExtent, vibratoCycles, vibratoHz: vibratoCycles / duration };
}

export function classifyTechnique(f: TechniqueFeatures, p: TechniqueParams = DEFAULT_TECHNIQUE_PARAMS): Technique {
  if (f.duration < p.minDuration) return "thuong";
  if (Math.abs(f.bend) >= p.minBend) return f.bend > 0 ? "nhan-len" : "nhan-xuong";
  if (
    f.vibratoExtent >= p.vibratoMinExtent &&
    f.vibratoCycles >= p.vibratoMinCycles &&
    f.vibratoHz >= p.vibratoMinHz &&
    f.vibratoHz <= p.vibratoMaxHz
  ) {
    return "rung";
  }
  return "thuong";
}

/** Một khung của đường micro: cao độ (null nếu không rõ) và âm lượng (dB, RMS của cửa sổ phân tích). */
export interface AudioFrame {
  t: number;
  midi: number | null;
  db: number;
}

export interface SegmenterParams {
  /** Tiếng gảy mới: âm lượng tăng ít nhất bấy nhiêu dB so với mức thấp nhất trong `attackLookbackSec` vừa qua. */
  attackDb: number;
  attackLookbackSec: number;
  /** Mất cao độ liên tục bấy nhiêu giây thì kết thúc nốt. */
  gapSec: number;
  /**
   * Cao độ NHẢY ít nhất bấy nhiêu nửa cung giữa hai khung có cao độ liên tiếp -> nốt mới (gảy sang dây khác khi dây cũ
   * còn ngân, âm lượng không tăng vọt). Nhấn dây làm cao độ TRƯỢT dần (khoảng 0.1-0.3 nửa cung mỗi khung) nên không bị
   * cắt. Infinity = tắt.
   */
  jumpSemitones: number;
}

/**
 * Chọn trên tập tune (cùng phép đo với DEFAULT_TECHNIQUE_PARAMS). Tách nốt bắt được 67% mốc bắt đầu nốt đơn âm trên tập
 * test (lệch <= 100 ms) - đây là chỗ yếu nhất của đường đo từ đầu tới cuối.
 */
export const DEFAULT_SEGMENTER_PARAMS: SegmenterParams = { attackDb: 8, attackLookbackSec: 0.05, gapSec: 0.2, jumpSemitones: 1 };

export interface TechniqueSegment {
  start: number;
  end: number;
  /** Cao độ đầu / cuối (làm tròn) để hiển thị "nhấn từ Rê lên Mi". */
  midiStart: number;
  midiEnd: number;
  technique: Technique;
  features: TechniqueFeatures;
}

/**
 * Tách đường micro thành từng NỐT theo tiếng gảy (âm lượng tăng đột ngột) chứ không theo cao độ: khi nhấn dây, cao độ
 * trượt liên tục từ nốt gốc lên nốt đích mà vẫn là MỘT nốt. Hết nốt khi có tiếng gảy mới hoặc mất cao độ `gapSec`.
 */
export class TechniqueSegmenter {
  private frames: PitchFrame[] = [];
  private recent: AudioFrame[] = [];
  private lastPitched = -Infinity;
  private seg: SegmenterParams;
  private tech: TechniqueParams;

  // Không dùng "parameter property" của TypeScript: bộ đo chạy file này bằng Node (chế độ chỉ bỏ kiểu) không hỗ trợ.
  constructor(seg: SegmenterParams = DEFAULT_SEGMENTER_PARAMS, tech: TechniqueParams = DEFAULT_TECHNIQUE_PARAMS) {
    this.seg = seg;
    this.tech = tech;
  }

  /** Đưa một khung vào; trả về nốt vừa kết thúc (nếu có). */
  push(f: AudioFrame): TechniqueSegment | null {
    this.recent.push(f);
    while (this.recent.length && f.t - this.recent[0].t > this.seg.attackLookbackSec) this.recent.shift();
    const floor = Math.min(...this.recent.map((r) => r.db));
    const attack = f.db - floor >= this.seg.attackDb;

    let done: TechniqueSegment | null = null;
    const gap = f.t - this.lastPitched > this.seg.gapSec;
    const prev = this.frames[this.frames.length - 1];
    const jump = f.midi !== null && prev !== undefined && Math.abs(f.midi - prev.midi) >= this.seg.jumpSemitones;
    if (this.frames.length && (attack || jump || (f.midi === null && gap))) done = this.finish();
    if (f.midi !== null) {
      this.frames.push({ t: f.t, midi: f.midi });
      this.lastPitched = f.t;
    }
    return done;
  }

  /** Kết thúc nốt đang ngân (ngắt micro, hết bài). */
  flush(): TechniqueSegment | null {
    return this.frames.length ? this.finish() : null;
  }

  private finish(): TechniqueSegment | null {
    const frames = this.frames;
    this.frames = [];
    if (frames.length < 3) return null;
    const features = techniqueFeatures(frames);
    const k = Math.max(1, Math.round(frames.length * 0.2));
    return {
      start: frames[0].t,
      end: frames[frames.length - 1].t,
      midiStart: Math.round(median(frames.slice(0, k).map((x) => x.midi))),
      midiEnd: Math.round(median(frames.slice(-k).map((x) => x.midi))),
      technique: classifyTechnique(features, this.tech),
      features,
    };
  }
}

/** Âm lượng (dB) của một cửa sổ mẫu: RMS đổi sang dB. */
export function rmsDb(buf: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return 10 * Math.log10(sum / Math.max(1, buf.length) + 1e-12);
}

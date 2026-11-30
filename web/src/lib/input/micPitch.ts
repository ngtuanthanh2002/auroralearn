import { PitchDetector } from "pitchy";
import { frequencyToMidiFloat } from "@/lib/music/notes";
import type { InputBus } from "./inputBus";
import { useTechniqueStore } from "@/lib/state/techniqueStore";
import { rmsDb, TechniqueSegmenter } from "./technique";
import { nowSeconds } from "./types";

/**
 * Nhận nốt từ micro (đàn thật không có MIDI). CHỈ ĐƠN ÂM: dùng thuật toán McLeod Pitch Method (thư viện pitchy).
 * Hợp âm / nhiều nốt cùng lúc sẽ KHÔNG nhận đúng - giới hạn đã biết.
 */
export interface MicPitchOptions {
  /** Độ rõ cao độ tối thiểu (0..1). Giá trị khởi điểm, cần tinh chỉnh. */
  minClarity?: number;
  /** Âm lượng tối thiểu (dB). Giá trị khởi điểm, cần tinh chỉnh. */
  minVolumeDecibels?: number;
  /** Số frame liên tiếp cùng cao độ để xác nhận nốt (chống nhiễu). */
  stableFrames?: number;
  fftSize?: number;
}

/**
 * Giá trị mặc định, CHỌN BẰNG PHÉP ĐO chứ không phỏng đoán (2026-09-17, công cụ `tools/mic-eval/`).
 *
 * Cách làm: dò 6 cấu hình trên 2 bản thu đàn tranh Trung Quốc có nhãn từng nốt (bộ Guzheng_Tech99), chọn cấu hình
 * tốt nhất trên 2 bản đó, rồi đo lại trên CẢ 5 bản, mỗi cấu hình chạy 3 lần vì phép đo qua trình duyệt có dao động.
 *
 *   Cấu hình cũ (0.9 / -40 dB / 3 khung):  P 0.408  R 0.587  F 0.475 (F từng lần 0.465-0.485), nhận 355 nốt
 *   Cấu hình dưới đây (0.9 / -30 dB / 5):  P 0.514  R 0.510  F 0.509 (F từng lần 0.467-0.545), nhận 240 nốt
 *   Mốc ngẫu nhiên (xáo cao độ):           F 0.05-0.10                (nhãn có 250 nốt)
 *
 * Kết luận: mức tăng F nằm trong dao động giữa các lần chạy, nhưng mức tăng độ chính xác (precision) thì không
 * (khoảng giá trị hai bên không giao nhau) và số nốt nhận thừa giảm từ 355 xuống 240 so với 250 nốt nhãn. Chấm
 * điểm bị hại vì nốt nhận thừa (bị tính là chơi sai) nhiều hơn vì nốt bỏ sót, nên chọn cấu hình chặt hơn.
 */
export const DEFAULT_MIC_OPTIONS: Required<MicPitchOptions> = {
  minClarity: 0.9,
  minVolumeDecibels: -30,
  stableFrames: 5,
  fftSize: 2048,
};

export interface MicConnection {
  dispose: () => void;
}

export async function connectMicPitch(bus: InputBus, options: MicPitchOptions = {}): Promise<MicConnection> {
  // Công cụ đo (tools/mic-eval) đặt window.__PIANOAI_MIC_OPTS__ để dò tham số; người dùng thường không có.
  const override = (globalThis as { __PIANOAI_MIC_OPTS__?: MicPitchOptions }).__PIANOAI_MIC_OPTS__ ?? {};
  const opts = { ...options, ...override };
  const minClarity = opts.minClarity ?? DEFAULT_MIC_OPTIONS.minClarity;
  const stableFrames = opts.stableFrames ?? DEFAULT_MIC_OPTIONS.stableFrames;
  const fftSize = opts.fftSize ?? DEFAULT_MIC_OPTIONS.fftSize;

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  let graph: { ctx: AudioContext; source: MediaStreamAudioSourceNode; analyser: AnalyserNode };
  let ctxOrNull: AudioContext | null = null;
  try {
    ctxOrNull = new AudioContext({ latencyHint: "interactive" });
    const src = ctxOrNull.createMediaStreamSource(stream);
    const an = ctxOrNull.createAnalyser();
    an.fftSize = fftSize;
    src.connect(an);
    graph = { ctx: ctxOrNull, source: src, analyser: an };
  } catch (e) {
    // Đã có quyền micro nhưng dựng đồ thị âm thanh lỗi (fftSize lạ, trình duyệt hết AudioContext): phải trả micro lại,
    // nếu không biểu tượng thu âm của trình duyệt sáng mãi.
    stream.getTracks().forEach((tr) => tr.stop());
    void ctxOrNull?.close();
    throw e;
  }
  const { ctx, source, analyser } = graph;

  const detector = PitchDetector.forFloat32Array(analyser.fftSize);
  detector.minVolumeDecibels = opts.minVolumeDecibels ?? DEFAULT_MIC_OPTIONS.minVolumeDecibels;
  const buffer = new Float32Array(analyser.fftSize);

  let candidate: number | null = null;
  let candidateCount = 0;
  let current: number | null = null;
  let raf = 0;
  // Nhận kỹ thuật (rung / nhấn) trên cùng đường cao độ, tách nốt theo tiếng gảy (lib/input/technique.ts). Chỉ hiển thị
  // nhận xét tham khảo, không ảnh hưởng nốt đưa vào bus.
  const segmenter = new TechniqueSegmenter();
  const publish = (seg: ReturnType<TechniqueSegmenter["push"]>) => {
    if (seg) useTechniqueStore.getState().set(seg);
  };

  const tick = () => {
    analyser.getFloatTimeDomainData(buffer);
    const [freq, clarity] = detector.findPitch(buffer, ctx.sampleRate);
    const pitched = clarity >= minClarity && freq > 0;
    const midi = pitched ? Math.round(frequencyToMidiFloat(freq)) : null;
    publish(segmenter.push({ t: nowSeconds(), midi: pitched ? frequencyToMidiFloat(freq) : null, db: rmsDb(buffer) }));

    if (midi === candidate) candidateCount++;
    else {
      candidate = midi;
      candidateCount = 1;
    }

    if (candidateCount >= stableFrames && candidate !== current) {
      const t = nowSeconds();
      if (current !== null) bus.emit({ type: "noteoff", midi: current, velocity: 0, time: t, source: "mic" });
      if (candidate !== null) bus.emit({ type: "noteon", midi: candidate, velocity: 0.8, time: t, source: "mic" });
      current = candidate;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      publish(segmenter.flush());
      bus.releaseAll("mic");
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}

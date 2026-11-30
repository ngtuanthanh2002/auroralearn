import * as Tone from "tone";
import { raceDeadline } from "./sampleLoader";
import { midiToFrequency } from "@/lib/music/notes";

/**
 * Âm nhạc cụ dây gảy (đàn tranh, đàn nguyệt) tổng hợp bằng Tone.PluckSynth (Karplus-Strong).
 *
 * ĐÂY LÀ ÂM TỔNG HỢP, KHÔNG PHẢI MẪU ÂM THU TỪ NHẠC CỤ THẬT: tham số chọn theo tai nghe để phân biệt hai cây đàn,
 * không mô phỏng một cây đàn cụ thể. Khi khách gửi bản thu từng dây, thay bằng Tone.Sampler như piano
 * (`lib/audio/pianoSampler.ts`) để có tiếng thật.
 */
export type StringTimbre = "dan-tranh" | "dan-nguyet";

const TIMBRE: Record<StringTimbre, ConstructorParameters<typeof Tone.PluckSynth>[0]> = {
  // Đàn tranh: dây thép, tiếng sáng, ngân dài.
  "dan-tranh": { attackNoise: 0.9, dampening: 5200, resonance: 0.97, release: 1.4 },
  // Đàn nguyệt: dây nylon, tiếng ấm và đục hơn, tắt nhanh hơn.
  "dan-nguyet": { attackNoise: 1.4, dampening: 2600, resonance: 0.93, release: 0.9 },
};

/** Số giọng phát cùng lúc; đàn tranh có thể gảy chồng vài dây nên để rộng tay. */
const VOICES = 8;

export class StringSynth {
  private voices: Tone.PluckSynth[] | null = null;
  private next = 0;

  constructor(private timbre: StringTimbre) {}

  private ensure(): Tone.PluckSynth[] {
    this.voices ??= Array.from({ length: VOICES }, () => new Tone.PluckSynth(TIMBRE[this.timbre]).toDestination());
    return this.voices;
  }

  get ready(): boolean {
    return this.voices !== null;
  }

  async init(): Promise<void> {
    // Hạn giờ cho resume(): trình duyệt trong ứng dụng có khi không bao giờ trả lời, không được để kẹt mãi.
    await raceDeadline(Tone.start(), 3000);
    Tone.getContext().lookAhead = 0; // phát ngay khi gảy, giống PianoSampler
    this.ensure();
  }

  /** Gảy một nốt. `velocity` 0..1 chỉ dùng để chỉnh âm lượng tương đối. */
  pluck(midi: number, velocity = 0.8, delaySec = 0): void {
    if (!this.voices) return; // chưa mở tiếng (cần thao tác người dùng trước)
    const voice = this.voices[this.next % VOICES];
    this.next++;
    voice.volume.value = Tone.gainToDb(Math.max(0.05, Math.min(1, velocity)));
    voice.triggerAttack(midiToFrequency(midi), Tone.now() + Math.max(0, delaySec));
  }

  dispose(): void {
    this.voices?.forEach((v) => v.dispose());
    this.voices = null;
  }
}

const shared = new Map<StringTimbre, StringSynth>();

export function getStringSynth(timbre: StringTimbre): StringSynth {
  let s = shared.get(timbre);
  if (!s) {
    s = new StringSynth(timbre);
    shared.set(timbre, s);
  }
  return s;
}

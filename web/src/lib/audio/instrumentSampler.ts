import * as Tone from "tone";
import { raceDeadline } from "./sampleLoader";
import { getStringSynth, type StringTimbre } from "./stringSynth";

/** Hạn giờ tải cả bộ mẫu âm nhạc cụ; quá hạn thì lùi về âm tổng hợp. */
const SAMPLE_SET_DEADLINE_MS = 15_000;
/** Hạn giờ cho `AudioContext.resume()`: trình duyệt trong ứng dụng có khi không bao giờ trả lời. */
const RESUME_DEADLINE_MS = 3_000;

/**
 * Phát tiếng nhạc cụ dây bằng MẪU ÂM THU THẬT (Tone.Sampler), lùi về âm tổng hợp nếu chưa có mẫu.
 *
 * Đàn tranh: mẫu âm lấy từ Versilian Community Sample Library (VCSL), thư mục
 * `Chordophones/Zithers/Dan Tranh/Normal`, mức lực mf, **giấy phép CC0 1.0** (public domain, dùng thương mại được,
 * không bắt buộc ghi công). Đã chuyển sang mp3 96 kbps, đặt ở `web/public/audio/dan-tranh/`.
 * Nguồn: https://github.com/sgossner/VCSL (LICENSE: CC0 1.0 Universal).
 *
 * Đàn nguyệt: CHƯA có bộ mẫu âm nào phát hành theo giấy phép cho phép dùng lại (đã tìm Freesound, VCSL, Wikimedia
 * ngày 2026-09-16) nên tạm dùng âm tổng hợp. Khi khách gửi bản thu từng dây theo `docs/05-thu-mau-am-nhac-cu.md`,
 * chỉ cần thêm thư mục mẫu và một mục trong `SAMPLE_SETS` là chuyển sang tiếng thật.
 */

export interface SampleSet {
  baseUrl: string;
  /** Tone.Sampler map: tên nốt -> tên file. */
  urls: Record<string, string>;
  /** Nguồn và giấy phép, hiển thị ở chân trang. */
  credit: string;
  /** Tầm cao độ MIDI có mẫu âm thu thật. Ngoài tầm này Tone.Sampler dịch cao độ, âm sắc kém dần. */
  sampledRange: { low: number; high: number };
}

export const SAMPLE_SETS: Partial<Record<StringTimbre, SampleSet>> = {
  "dan-tranh": {
    baseUrl: "/audio/dan-tranh/",
    urls: {
      B1: "B1.mp3",
      "C#2": "Cs2.mp3",
      "D#2": "Ds2.mp3",
      "F#2": "Fs2.mp3",
      "G#2": "Gs2.mp3",
      B2: "B2.mp3",
      "C#3": "Cs3.mp3",
      "D#3": "Ds3.mp3",
      "F#3": "Fs3.mp3",
      "G#3": "Gs3.mp3",
      B3: "B3.mp3",
      "C#4": "Cs4.mp3",
      "D#4": "Ds4.mp3",
      "F#4": "Fs4.mp3",
      "G#4": "Gs4.mp3",
      B4: "B4.mp3",
    },
    credit: "Đàn tranh: Versilian Community Sample Library (CC0 1.0)",
    // Kiểm tra ngày 2026-09-17 trên GitHub sgossner/VCSL (Chordophones/Zithers/Dan Tranh/Normal): bộ mẫu chỉ có
    // từ B1 tới B4, không có nốt cao hơn. Dây cao của bản 17 dây vượt quá tầm này nên bị dịch cao độ lên.
    sampledRange: { low: 35, high: 71 }, // B1 .. B4
  },
};

/** Tầm cao độ có mẫu âm thu thật của nhạc cụ; `null` nghĩa là chưa có bộ mẫu nào (đang dùng âm tổng hợp). */
export function sampledRange(timbre: StringTimbre): { low: number; high: number } | null {
  return SAMPLE_SETS[timbre]?.sampledRange ?? null;
}

export type SoundKind = "sampler" | "synth";

class InstrumentSampler {
  private sampler: Tone.Sampler | null = null;
  private loading: Promise<SoundKind> | null = null;
  private kind: SoundKind = "synth";

  constructor(private timbre: StringTimbre) {}

  get soundKind(): SoundKind {
    return this.kind;
  }

  get ready(): boolean {
    return this.kind === "sampler" ? this.sampler !== null : getStringSynth(this.timbre).ready;
  }

  /** Tải mẫu âm; nếu không có bộ mẫu hoặc tải lỗi thì dùng âm tổng hợp. */
  init(): Promise<SoundKind> {
    this.loading ??= (async () => {
      await raceDeadline(Tone.start(), RESUME_DEADLINE_MS);
      Tone.getContext().lookAhead = 0;
      const set = SAMPLE_SETS[this.timbre];
      if (!set) {
        await getStringSynth(this.timbre).init();
        this.kind = "synth";
        return this.kind;
      }
      try {
        const sampler = new Tone.Sampler({ urls: set.urls, baseUrl: set.baseUrl, release: 1.4 }).toDestination();
        // `Tone.loaded()` chờ mọi buffer và `fetch` không có hạn giờ: mạng di động treo một file là kẹt vĩnh viễn
        // (đo trên piano 2026-09-20). Quá hạn thì dùng âm tổng hợp chứ không để người học ngồi chờ.
        const done = await raceDeadline(Tone.loaded(), SAMPLE_SET_DEADLINE_MS);
        if (!done || !sampler.loaded) throw new Error("quá hạn tải mẫu âm");
        this.sampler = sampler;
        this.kind = "sampler";
      } catch (err) {
        console.error("Không tải được mẫu âm, dùng âm tổng hợp", err);
        await getStringSynth(this.timbre).init();
        this.kind = "synth";
      }
      return this.kind;
    })();
    return this.loading;
  }

  /** `delaySec`: lên lịch theo đồng hồ âm thanh (Tone.now() + delay), dùng khi máy chơi mẫu / chơi kèm. */
  pluck(midi: number, velocity = 0.85, delaySec = 0): void {
    if (this.sampler) {
      // Dây gảy tự tắt: độ dài lấy theo mẫu âm, chỉ cần triggerAttack.
      this.sampler.triggerAttack(Tone.Frequency(midi, "midi").toFrequency(), Tone.now() + Math.max(0, delaySec), Math.max(0.05, Math.min(1, velocity)));
      return;
    }
    getStringSynth(this.timbre).pluck(midi, velocity, delaySec);
  }

  dispose(): void {
    this.sampler?.dispose();
    this.sampler = null;
    this.loading = null;
    this.kind = "synth";
  }
}

const shared = new Map<StringTimbre, InstrumentSampler>();

export function getInstrumentSound(timbre: StringTimbre): InstrumentSampler {
  let s = shared.get(timbre);
  if (!s) {
    s = new InstrumentSampler(timbre);
    shared.set(timbre, s);
  }
  return s;
}

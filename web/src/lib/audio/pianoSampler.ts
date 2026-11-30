import * as Tone from "tone";
import { letterName } from "@/lib/music/notes";
import {
  fetchArrayBuffer,
  fetchSampleData,
  loadSamples,
  raceDeadline,
  type SampleLoaderDeps,
  type SampleRequest,
} from "./sampleLoader";

/**
 * Âm thanh piano bằng Tone.Sampler với bộ mẫu Salamander Grand Piano (Alexander Holm, CC BY 3.0 - PHẢI ghi công trong UI).
 * File mp3 tự host ở `web/public/audio/salamander/` (30 file, khoảng 2 MB).
 * Mẫu được lấy cách nhau quãng 3 thứ (C, D#, F#, A); Sampler tự dịch cao độ cho các nốt còn lại.
 */
export const SALAMANDER_BASE_URL = "/audio/salamander/";

/** Hạn giờ chờ mẫu âm phần lõi trước khi cho chơi bằng số mẫu đã có. */
export const CORE_DEADLINE_MS = 12_000;
/** Hạn giờ cho `AudioContext.resume()`: trình duyệt trong ứng dụng (Zalo, Facebook) có khi không bao giờ trả lời. */
const RESUME_DEADLINE_MS = 3_000;
/** Đợt mẫu âm đầu tiên: vài nốt quanh giữa bàn phím, tải xong là chơi được. */
const SEED_COUNT = 4;
const SEED_ENOUGH = 2;
/** Số luồng cho đợt đầu: ít luồng thì từng file về sớm hơn trên mạng yếu. */
const SEED_PARALLEL = 2;
/** Tầm cao độ tải trước: phần lớn bài học nằm trong đây, ngoài tầm này Sampler dịch cao độ từ mẫu gần nhất. */
const CORE_LOW = 36; // C2
const CORE_HIGH = 84; // C6

export function salamanderUrls(): Record<string, string> {
  const urls: Record<string, string> = { A0: "A0.mp3" };
  for (let octave = 1; octave <= 7; octave++) {
    urls[`C${octave}`] = `C${octave}.mp3`;
    urls[`D#${octave}`] = `Ds${octave}.mp3`;
    urls[`F#${octave}`] = `Fs${octave}.mp3`;
    urls[`A${octave}`] = `A${octave}.mp3`;
  }
  urls.C8 = "C8.mp3";
  return urls;
}

/**
 * Danh sách mẫu âm, XẾP TỪ GIỮA BÀN PHÍM RA HAI ĐẦU: mạng chậm thì các mẫu về trước là các mẫu hay dùng nhất,
 * nên chơi được sớm mà tiếng vẫn gần đúng.
 */
export function salamanderSamples(): SampleRequest[] {
  const items: SampleRequest[] = [{ note: "A0", midi: 21, file: "A0.mp3" }];
  for (let octave = 1; octave <= 7; octave++) {
    const base = 12 * (octave + 1);
    items.push({ note: `C${octave}`, midi: base, file: `C${octave}.mp3` });
    items.push({ note: `D#${octave}`, midi: base + 3, file: `Ds${octave}.mp3` });
    items.push({ note: `F#${octave}`, midi: base + 6, file: `Fs${octave}.mp3` });
    items.push({ note: `A${octave}`, midi: base + 9, file: `A${octave}.mp3` });
  }
  items.push({ note: "C8", midi: 108, file: "C8.mp3" });
  return items.sort((a, b) => Math.abs(a.midi - 60) - Math.abs(b.midi - 60));
}

/** Mẫu âm chia làm hai đợt: phần lõi phải có trước khi vào bài, phần còn lại tải ngầm. */
export function splitSamples(items: readonly SampleRequest[] = salamanderSamples()) {
  const inCore = (s: SampleRequest) => s.midi >= CORE_LOW && s.midi <= CORE_HIGH;
  return { core: items.filter(inCore), rest: items.filter((s) => !inCore(s)) };
}

/**
 * Tải trước phần lõi vào bộ nhớ đệm ngay khi mở trang (chưa cần AudioContext, trình duyệt chỉ chặn PHÁT tiếng
 * trước thao tác người dùng, không chặn tải file). `fetchSampleData` nhớ theo url nên lúc khởi tạo thật
 * KHÔNG tải lại lần nữa (trước 2026-09-20 đo được 60 request cho 30 file vì Tone tải lại từ đầu).
 */
let prefetched = false;
export function prefetchPianoSamples(baseUrl = SALAMANDER_BASE_URL): void {
  if (prefetched || typeof fetch !== "function") return;
  prefetched = true;
  const { core } = splitSamples();
  const warm = (items: SampleRequest[], concurrency?: number) =>
    Promise.all(
      items.map((item) =>
        fetchSampleData(`${baseUrl}${item.file}`, browserDeps(), concurrency ? { concurrency } : {}).catch(() => {
          /* mất mạng hoặc bị chặn: lúc bấm Bắt đầu sẽ thử lại */
        }),
      ),
    );
  // Vài mẫu giữa bàn phím trước (ít luồng song song để về sớm), phần lõi còn lại xếp hàng sau.
  void warm(core.slice(0, SEED_COUNT), SEED_PARALLEL).then(() => warm(core.slice(SEED_COUNT)));
}

function browserDeps(): SampleLoaderDeps {
  return {
    fetchBuffer: fetchArrayBuffer,
    decode: (data) => Tone.getContext().decodeAudioData(data),
  };
}

/** Kết quả một lần khởi tạo âm thanh. `init()` KHÔNG BAO GIỜ ném lỗi, luôn kết thúc trong thời gian có hạn. */
export interface AudioLoadResult {
  /** Số mẫu âm đã dùng được. 0 nghĩa là không có tiếng. */
  loaded: number;
  total: number;
  /** Lời nhắn hiển thị cho người dùng khi không tải được mẫu nào. */
  error: string | null;
}

export class PianoSampler {
  private sampler: Tone.Sampler | null = null;
  private loading: Promise<AudioLoadResult> | null = null;
  private loaded = 0;
  private total = salamanderSamples().length;
  /**
   * Tăng mỗi lần `load()` mới hoặc `dispose()`. Chuỗi tải ngầm của lần trước (vẫn chạy sau khi `init()` trả kết quả)
   * chỉ được thêm mẫu khi còn đúng thế hệ: trước đây nó hồi sinh Sampler đã dispose, và khi thử lại thì hai chuỗi cùng
   * đếm `loaded` nên tiến độ vượt quá tổng số mẫu.
   */
  private generation = 0;
  private readyListeners = new Set<() => void>();

  /** Có ít nhất một mẫu âm là phát được tiếng (Sampler tự dịch cao độ cho các nốt còn thiếu). */
  get ready(): boolean {
    return this.sampler !== null && this.loaded > 0;
  }

  /** Số mẫu âm đã tải xong, để giao diện báo tiến độ. */
  get loadedCount(): number {
    return this.loaded;
  }

  get sampleCount(): number {
    return this.total;
  }

  /**
   * Gọi `cb` một lần khi bắt đầu có tiếng. Cần vì mẫu âm có thể về SAU khi `init()` đã trả "không tải được" (mạng
   * chậm): trước đây giao diện vẫn báo lỗi dù đàn đã kêu.
   */
  onReady(cb: () => void): () => void {
    if (this.ready) {
      cb();
      return () => {};
    }
    this.readyListeners.add(cb);
    return () => this.readyListeners.delete(cb);
  }

  /**
   * Phải gọi sau một thao tác của người dùng (chính sách autoplay của trình duyệt).
   * Bảo đảm kết thúc: hạn giờ cho từng file, hạn giờ cho cả đợt lõi, hạn giờ cho cả `AudioContext.resume()`.
   */
  init(baseUrl = SALAMANDER_BASE_URL): Promise<AudioLoadResult> {
    // Thất bại thì XÓA promise đã nhớ, nếu không lần bấm sau vẫn nhận lại đúng promise hỏng đó (lỗi cũ: hỏng
    // một lần là mất âm thanh tới hết phiên, phải tải lại trang).
    this.loading ??= this.load(baseUrl).then((res) => {
      if (res.loaded === 0) this.loading = null;
      return res;
    });
    return this.loading;
  }

  private async load(baseUrl: string): Promise<AudioLoadResult> {
    const started = await raceDeadline(Tone.start(), RESUME_DEADLINE_MS);
    // Tone.now() = currentTime + lookAhead. Đặt 0 để tiếng phát ngay khi nhấn (docs Tone: "set to 0 to get the
    // lowest latency"). Mọi lịch phát trong app đều dùng Tone.now() nên vẫn đồng bộ.
    Tone.getContext().lookAhead = 0;

    const deps = browserDeps();
    const { core, rest } = splitSamples();
    this.total = core.length + rest.length;
    const gen = ++this.generation;
    const add = (item: SampleRequest, buffer: AudioBuffer | null) => {
      if (!buffer || gen !== this.generation) return;
      const wasReady = this.ready;
      this.loaded++;
      if (this.sampler) this.sampler.add(item.note as Tone.Unit.Note, buffer);
      else this.sampler = new Tone.Sampler({ urls: { [item.note]: buffer }, release: 1 }).toDestination();
      if (!wasReady && this.ready) {
        const listeners = [...this.readyListeners];
        this.readyListeners.clear();
        for (const cb of listeners) cb();
      }
    };

    // Đợt ĐẦU chỉ vài mẫu quanh giữa bàn phím, tải ít luồng song song để từng file về SỚM: ở 150 kbps mà tải 6
    // file cùng lúc thì sau 13 giây chưa file nào xong, vào bài không có tiếng nào (đo 2026-09-20).
    // Đủ `SEED_ENOUGH` mẫu (hoặc hết hạn giờ) là vào bài được; phần còn lại thêm vào lúc nào hay lúc đó.
    const seed = core.slice(0, SEED_COUNT);
    let reachedEnough = () => {};
    const enoughReady = new Promise<void>((resolve) => {
      reachedEnough = resolve;
    });
    const onOne = (item: SampleRequest, buffer: AudioBuffer | null) => {
      add(item, buffer);
      if (this.loaded >= SEED_ENOUGH) reachedEnough();
    };

    const seedPromise = loadSamples(seed, baseUrl, deps, { concurrency: SEED_PARALLEL }, onOne);
    await Promise.race([raceDeadline(seedPromise, CORE_DEADLINE_MS), enoughReady]);
    void seedPromise
      .then(() => loadSamples(core.slice(SEED_COUNT), baseUrl, deps, {}, add))
      .then(() => loadSamples(rest, baseUrl, deps, {}, add))
      .catch(() => {});

    if (this.loaded > 0) return { loaded: this.loaded, total: this.total, error: null };
    return {
      loaded: 0,
      total: this.total,
      error: started
        ? "không tải được mẫu âm piano (mạng chậm hoặc bị chặn)"
        : "trình duyệt chưa cho bật âm thanh",
    };
  }

  // Mọi lệnh phát đều bỏ qua khi mẫu âm chưa tải xong: Tone.Sampler ném "buffer is either not set or not loaded"
  // (E2E MIDI giả 2026-09-14: nốt MIDI tới trước khi tải xong làm lỗi lan ra InputBus, phím không sáng, không chấm điểm).

  noteOn(midi: number, velocity = 0.8): void {
    if (!this.ready) return;
    this.sampler?.triggerAttack(letterName(midi), Tone.now(), velocity);
  }

  noteOff(midi: number): void {
    if (!this.ready) return;
    this.sampler?.triggerRelease(letterName(midi), Tone.now());
  }

  /** Lên lịch phát theo đồng hồ âm thanh (`Tone.now()` + delay), không dùng setTimeout. */
  play(midi: number, duration: number, delaySec = 0, velocity = 0.8): void {
    if (!this.ready) return;
    this.sampler?.triggerAttackRelease(letterName(midi), duration, Tone.now() + delaySec, velocity);
  }

  releaseAll(): void {
    if (!this.ready) return;
    this.sampler?.releaseAll(Tone.now());
  }

  /** dB, 0 = mặc định. */
  setVolume(db: number): void {
    if (this.sampler) this.sampler.volume.value = db;
  }

  dispose(): void {
    this.generation++;
    this.sampler?.dispose();
    this.sampler = null;
    this.loading = null;
    this.loaded = 0;
  }
}

let shared: PianoSampler | null = null;
export function getPianoSampler(): PianoSampler {
  shared ??= new PianoSampler();
  return shared;
}

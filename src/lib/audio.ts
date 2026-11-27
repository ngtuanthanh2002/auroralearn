"use client";

/**
 * Engine âm thanh siêu nhẹ dựa trên Web Audio:
 * - Sampler piano (Salamander Grand Piano, CC BY 3.0) tự host trong /public/audio/piano
 * - Pitch-shift từ sample gần nhất (tối đa ±1.5 cung)
 * - Synth dự phòng khi sample chưa tải xong
 * - Click máy gõ nhịp được lập lịch bằng đồng hồ AudioContext
 */

const SAMPLES: ReadonlyArray<readonly [string, number]> = [
  ["A2", 45], ["C3", 48], ["Ds3", 51], ["Fs3", 54], ["A3", 57],
  ["C4", 60], ["Ds4", 63], ["Fs4", 66], ["A4", 69],
  ["C5", 72], ["Ds5", 75], ["Fs5", 78], ["A5", 81], ["C6", 84], ["Ds6", 87],
];

interface Voice {
  gain: GainNode;
  stop: (when: number) => void;
}

type Listener = () => void;

class PianoEngine {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private buffers = new Map<number, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private voices = new Map<number, Voice[]>();
  private listeners = new Set<Listener>();
  private _loaded = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (this.ctx) return this.ctx;
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC({ latencyHint: "interactive" });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    const out = ctx.createGain();
    out.gain.value = 0.85;
    out.connect(comp).connect(ctx.destination);
    ctx.addEventListener("statechange", () => this.emit());
    this.ctx = ctx;
    this.out = out;
    return ctx;
  }

  get ready() {
    return this.ctx?.state === "running";
  }

  get loaded() {
    return this._loaded;
  }

  /** Thời gian hiện tại theo đồng hồ âm thanh (giây). */
  get now() {
    return this.ctx?.currentTime ?? 0;
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  /** Tải sample (có thể gọi trước khi người dùng tương tác: context vẫn decode được khi đang suspended). */
  load() {
    if (this.loading) return this.loading;
    const ctx = this.ensureContext();
    if (!ctx) return Promise.resolve();
    this.loading = Promise.all(
      SAMPLES.map(async ([name, midi]) => {
        try {
          const res = await fetch(`/audio/piano/${name}.mp3`);
          if (!res.ok) return;
          const data = await res.arrayBuffer();
          const buf = await ctx.decodeAudioData(data);
          this.buffers.set(midi, buf);
        } catch {
          /* bỏ qua: synth dự phòng sẽ lo */
        }
      }),
    ).then(() => {
      this._loaded = this.buffers.size > 0;
      this.emit();
    });
    return this.loading;
  }

  /** Mở khóa âm thanh: gọi trong handler của thao tác người dùng (pointerdown/keydown). */
  unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return Promise.resolve();
    void this.load();
    if (ctx.state === "running") return Promise.resolve();
    return ctx
      .resume()
      .then(() => this.emit())
      .catch(() => undefined);
  }

  /** Độ trễ đầu ra ước tính (giây), để bù khi chấm nhịp. */
  get latency() {
    const ctx = this.ctx as (AudioContext & { outputLatency?: number }) | null;
    if (!ctx) return 0;
    return (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  }

  private nearestSample(midi: number) {
    let best: number | null = null;
    for (const m of this.buffers.keys()) {
      if (best === null || Math.abs(m - midi) < Math.abs(best - midi)) best = m;
    }
    return best;
  }

  private startVoice(midi: number, velocity: number, when: number): Voice | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.out) return null;
    const gain = ctx.createGain();
    gain.connect(this.out);
    const peak = 0.25 + velocity * 0.75;
    const sampleMidi = this.nearestSample(midi);

    if (sampleMidi !== null) {
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.get(sampleMidi)!;
      src.playbackRate.value = Math.pow(2, (midi - sampleMidi) / 12);
      src.connect(gain);
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(peak, when + 0.005);
      src.start(when);
      return {
        gain,
        stop: (t) => {
          gain.gain.cancelScheduledValues(t);
          gain.gain.setValueAtTime(gain.gain.value, t);
          gain.gain.setTargetAtTime(0, t, 0.12);
          src.stop(t + 1.2);
        },
      };
    }

    // Synth dự phòng: hai oscillator + lọc thấp, tắt dần như dây đàn
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(8000, freq * 8), when);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 2), when + 1.2);
    filter.connect(gain);
    const o1 = ctx.createOscillator();
    o1.type = "triangle";
    o1.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = "sine";
    o2.frequency.value = freq * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.3;
    o1.connect(filter);
    o2.connect(g2).connect(filter);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(peak * 0.5, when + 0.008);
    gain.gain.exponentialRampToValueAtTime(peak * 0.12, when + 1.6);
    o1.start(when);
    o2.start(when);
    return {
      gain,
      stop: (t) => {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), t);
        gain.gain.setTargetAtTime(0, t, 0.08);
        o1.stop(t + 0.8);
        o2.stop(t + 0.8);
      },
    };
  }

  noteOn(midi: number, velocity = 0.8) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
    const v = this.startVoice(midi, velocity, ctx.currentTime);
    if (!v) return;
    const list = this.voices.get(midi) ?? [];
    list.push(v);
    this.voices.set(midi, list);
  }

  noteOff(midi: number) {
    const ctx = this.ctx;
    const list = this.voices.get(midi);
    if (!ctx || !list?.length) return;
    // giữ âm thêm một chút cho tự nhiên (như pedal nhẹ)
    const t = ctx.currentTime + 0.12;
    list.forEach((v) => v.stop(t));
    this.voices.delete(midi);
  }

  /** Phát một nốt trong `duration` giây, có thể trễ `delay` giây. */
  play(midi: number, duration = 1.2, velocity = 0.75, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
    const when = ctx.currentTime + Math.max(0, delay);
    const v = this.startVoice(midi, velocity, when);
    v?.stop(when + duration);
  }

  /** Click máy gõ nhịp sau `delay` giây. */
  click(accent: boolean, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.out) return;
    const when = ctx.currentTime + Math.max(0, delay);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = accent ? 1760 : 1175;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(accent ? 0.35 : 0.22, when + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
    osc.connect(g).connect(this.out);
    osc.start(when);
    osc.stop(when + 0.08);
  }

  /** Hợp âm “level up” khi qua bài. */
  celebrate() {
    [72, 76, 79, 84].forEach((m, i) => this.play(m, 0.9, 0.45, i * 0.085));
  }
}

let engine: PianoEngine | null = null;
export function getPianoEngine() {
  if (!engine) engine = new PianoEngine();
  return engine;
}

import * as Tone from "tone";

/** Tiếng gõ nhịp ngắn; phách mạnh cao hơn. Lên lịch theo đồng hồ âm thanh. */
export class Metronome {
  private synth: Tone.Synth | null = null;

  private ensure(): Tone.Synth {
    this.synth ??= new Tone.Synth({
      oscillator: { type: "square" },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.01 },
      volume: -10,
    }).toDestination();
    return this.synth;
  }

  /** @param delaySec thời gian (giây, theo đồng hồ âm thanh) kể từ bây giờ. */
  click(accent: boolean, delaySec = 0): void {
    this.ensure().triggerAttackRelease(accent ? 1760 : 1320, 0.03, Tone.now() + Math.max(0, delaySec), accent ? 0.9 : 0.55);
  }

  dispose(): void {
    this.synth?.dispose();
    this.synth = null;
  }
}

let shared: Metronome | null = null;
export function getMetronome(): Metronome {
  shared ??= new Metronome();
  return shared;
}

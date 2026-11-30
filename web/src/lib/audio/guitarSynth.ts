import * as Tone from "tone";
import { midiToFrequency } from "@/lib/music/notes";

/**
 * Âm guitar tổng hợp bằng Tone.PluckSynth (thuật toán Karplus–Strong). PluckSynth là đơn âm → 6 instance, mỗi dây một cái.
 * Tham số âm sắc là giá trị khởi điểm chọn theo tai nghe, không mô phỏng một cây đàn cụ thể.
 */
export class GuitarSynth {
  private strings: Tone.PluckSynth[] | null = null;

  private ensure(): Tone.PluckSynth[] {
    this.strings ??= Array.from({ length: 6 }, () =>
      new Tone.PluckSynth({ attackNoise: 1.2, dampening: 3800, resonance: 0.96, release: 1 }).toDestination(),
    );
    return this.strings;
  }

  /**
   * Quạt hợp âm. `midisByString[i]` = nốt của dây i (0 = dây 6 trầm), null nếu không gảy.
   * @param direction "D" quạt xuống (trầm → cao), "U" quạt lên (cao → trầm)
   * @param spread thời gian giữa hai dây liên tiếp (giây)
   */
  strum(midisByString: readonly (number | null)[], direction: "D" | "U", delaySec = 0, spread = 0.018): void {
    const strings = this.ensure();
    const order = direction === "D" ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0];
    let k = 0;
    for (const i of order) {
      const midi = midisByString[i];
      if (midi === null || midi === undefined) continue;
      strings[i].triggerAttack(midiToFrequency(midi), Tone.now() + Math.max(0, delaySec) + k * spread);
      k++;
    }
  }

  dispose(): void {
    this.strings?.forEach((s) => s.dispose());
    this.strings = null;
  }
}

let shared: GuitarSynth | null = null;
export function getGuitarSynth(): GuitarSynth {
  shared ??= new GuitarSynth();
  return shared;
}

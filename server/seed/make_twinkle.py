"""Tạo file MIDI demo "Twinkle Twinkle Little Star" (giai điệu dân gian Pháp thế kỷ 18
"Ah! vous dirai-je, maman" - public domain). Phần tay trái (nốt gốc nửa phách... nửa nốt trắng)
là bản phối đơn giản tự viết cho demo.

Chạy: `.venv\\Scripts\\python seed\\make_twinkle.py` trong thư mục server/.
"""

from __future__ import annotations

from pathlib import Path

import pretty_midi

BPM = 100.0
BEAT = 60.0 / BPM

C4, D4, E4, F4, G4, A4 = 60, 62, 64, 65, 67, 69
# (cao độ, số phách) theo từng ô nhịp 4/4
MELODY_BARS = [
    [(C4, 1), (C4, 1), (G4, 1), (G4, 1)],
    [(A4, 1), (A4, 1), (G4, 2)],
    [(F4, 1), (F4, 1), (E4, 1), (E4, 1)],
    [(D4, 1), (D4, 1), (C4, 2)],
    [(G4, 1), (G4, 1), (F4, 1), (F4, 1)],
    [(E4, 1), (E4, 1), (D4, 2)],
    [(G4, 1), (G4, 1), (F4, 1), (F4, 1)],
    [(E4, 1), (E4, 1), (D4, 2)],
]
MELODY_BARS += MELODY_BARS[:4]

C3, F3, G3 = 48, 53, 55
# nốt gốc tay trái, mỗi nốt 2 phách
BASS_BARS = [
    [C3, C3], [F3, C3], [F3, C3], [G3, C3],
    [C3, F3], [C3, G3], [C3, F3], [C3, G3],
]
BASS_BARS += BASS_BARS[:4]


def build() -> pretty_midi.PrettyMIDI:
    pm = pretty_midi.PrettyMIDI(initial_tempo=BPM)
    pm.time_signature_changes.append(pretty_midi.TimeSignature(4, 4, 0.0))
    rh = pretty_midi.Instrument(program=0, name="Right Hand (Melody)")
    lh = pretty_midi.Instrument(program=0, name="Left Hand")
    t = 0.0
    for bar in MELODY_BARS:
        for pitch, beats in bar:
            rh.notes.append(pretty_midi.Note(velocity=90, pitch=pitch, start=t, end=t + beats * BEAT * 0.95))
            t += beats * BEAT
    t = 0.0
    for bar in BASS_BARS:
        for pitch in bar:
            lh.notes.append(pretty_midi.Note(velocity=70, pitch=pitch, start=t, end=t + 2 * BEAT * 0.95))
            t += 2 * BEAT
    pm.instruments += [rh, lh]
    return pm


if __name__ == "__main__":
    out = Path(__file__).resolve().parent / "twinkle_twinkle_little_star.mid"
    build().write(str(out))
    print(f"Đã ghi {out}")

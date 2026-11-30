"""Dữ liệu tổng hợp có ground-truth dùng chung cho test."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pianoai_analyzer.theory.notes import RawNote  # noqa: E402

BEAT = 0.5  # 120 BPM

# Tiến trình C – Am – F – G, mỗi hợp âm 1 ô nhịp 4/4
PROGRESSION = [
    ("C", [48, 52, 55], [72, 76, 79, 76]),
    ("Am", [45, 48, 52], [69, 72, 76, 72]),
    ("F", [41, 45, 48], [65, 69, 72, 69]),
    ("G", [43, 47, 50], [67, 71, 74, 71]),
]


def make_progression(with_tracks: bool = True) -> list[RawNote]:
    notes: list[RawNote] = []
    for bar, (_, chord, melody) in enumerate(PROGRESSION):
        t0 = bar * 4 * BEAT
        for m in chord:
            notes.append(RawNote(m, t0, 4 * BEAT, 0.6, "lh" if with_tracks else None))
        for k, m in enumerate(melody):
            notes.append(RawNote(m, t0 + k * BEAT, BEAT, 0.8, "rh" if with_tracks else None))
    return notes


@pytest.fixture
def progression_notes() -> list[RawNote]:
    return make_progression(True)


@pytest.fixture
def progression_beats() -> list[float]:
    return [i * BEAT for i in range(17)]

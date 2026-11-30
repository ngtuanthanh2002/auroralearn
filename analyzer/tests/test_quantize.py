import numpy as np
import pytest

from pianoai_analyzer.theory.notes import RawNote
from pianoai_analyzer.theory.quantize import (
    beat_to_time,
    beats_from_bpm,
    dedupe_notes,
    estimate_tempo_from_onsets,
    extend_beats,
    median_bpm,
    quantize_notes,
    subdivision_grid,
    time_to_beat,
)


def test_beats_from_bpm_covers_duration():
    b = beats_from_bpm(120, 2.1)
    assert b[0] == 0.0 and b[1] == pytest.approx(0.5)
    assert b[-1] >= 2.1


def test_subdivision_grid_with_tempo_change():
    beats = [0.0, 0.5, 1.0, 1.75, 2.5]
    grid = subdivision_grid(beats, 2)
    assert np.allclose(grid, [0, 0.25, 0.5, 0.75, 1.0, 1.375, 1.75, 2.125, 2.5])


def test_quantize_respects_local_tempo():
    beats = [0.0, 0.5, 1.0, 1.75, 2.5]
    notes = [RawNote(60, 1.36, 0.40, 0.8), RawNote(62, 0.26, 0.2, 0.8)]
    q = quantize_notes(notes, beats, 2)
    assert q[0].start == pytest.approx(1.375)
    assert q[0].start + q[0].duration == pytest.approx(1.75)
    assert q[1].start == pytest.approx(0.25)
    assert q[1].duration == pytest.approx(0.25)


def test_quantize_min_duration_and_overflow():
    beats = [0.0, 0.5, 1.0]
    q = quantize_notes([RawNote(60, 0.49, 0.01, 1.0), RawNote(64, 0.9, 0.6, 1.0)], beats, 4)
    assert q[0].start == pytest.approx(0.5) and q[0].duration == pytest.approx(0.125)
    assert q[1].start == pytest.approx(0.875)
    assert q[1].start + q[1].duration == pytest.approx(1.5)  # ngoại suy quá cuối lưới


def test_extend_and_beat_conversion():
    b = extend_beats([1.0, 1.5, 2.0], until=3.1)
    assert b[0] == pytest.approx(0.0)
    assert b[-1] >= 3.1
    assert time_to_beat(1.25, [1.0, 1.5, 2.0]) == pytest.approx(0.5)
    assert beat_to_time(3.0, [1.0, 1.5, 2.0]) == pytest.approx(2.5)
    assert median_bpm([0, 0.5, 1.0, 1.5]) == pytest.approx(120)


def test_dedupe():
    d = dedupe_notes([RawNote(60, 0.0, 0.5, 0.5), RawNote(60, 0.0, 1.0, 0.9), RawNote(62, 0.0, 1.0, 0.9)])
    assert len(d) == 2
    assert d[0].duration == 1.0 and d[0].velocity == 0.9


def test_estimate_tempo_from_onsets():
    period = 60 / 100
    onsets = [0.2 + i * period for i in range(24)] + [0.2 + (i + 0.5) * period for i in range(0, 24, 4)]
    bpm, phase, conf = estimate_tempo_from_onsets(onsets)
    assert bpm == pytest.approx(100, abs=1.5)
    assert phase == pytest.approx(0.2, abs=0.03)
    assert 0 <= conf <= 1

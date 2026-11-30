import numpy as np
import pytest

from pianoai_analyzer.theory.fingering import suggest_fingering
from pianoai_analyzer.theory.hands import assign_hands
from pianoai_analyzer.theory.melody import drop_low_outliers, segment_f0_to_notes, skyline_melody
from pianoai_analyzer.theory.notes import RawNote


# ---------- hands ----------
def test_hands_by_track(progression_notes):
    hands = assign_hands(progression_notes)
    for n, h in zip(progression_notes, hands):
        assert h == ("right" if n.track == "rh" else "left")


def test_hands_by_track_with_melody_track():
    notes = [RawNote(40, 0, 1, 0.5, "voc"), RawNote(70, 0, 1, 0.5, "acc")]
    assert assign_hands(notes, melody_track="voc") == ["right", "left"]


def test_hands_by_pitch_chord_cluster():
    notes = [RawNote(m, 0.0, 1.0, 0.8) for m in (48, 52, 55, 72, 76)]
    assert assign_hands(notes) == ["left", "left", "left", "right", "right"]


def test_hands_by_pitch_sequence():
    notes = [RawNote(36, 0, 0.5, 0.8), RawNote(76, 0.5, 0.5, 0.8), RawNote(43, 1.0, 0.5, 0.8), RawNote(79, 1.5, 0.5, 0.8)]
    assert assign_hands(notes) == ["left", "right", "left", "right"]


def test_hands_span_constraint():
    # 5 nốt trải 3 quãng tám không thể một tay bấm
    notes = [RawNote(m, 0.0, 1.0, 0.8) for m in (60, 64, 67, 84, 88)]
    hands = assign_hands(notes)
    assert "left" in hands and "right" in hands


# ---------- fingering ----------
def _seq(pitches, dt=0.25):
    return [RawNote(p, i * dt, dt, 0.8) for i, p in enumerate(pitches)]


def test_right_hand_five_finger_position():
    assert suggest_fingering(_seq([60, 62, 64, 65, 67]), "right") == [1, 2, 3, 4, 5]


def test_left_hand_five_finger_position():
    assert suggest_fingering(_seq([48, 50, 52, 53, 55]), "left") == [5, 4, 3, 2, 1]


def test_scale_uses_thumb_under():
    f = suggest_fingering(_seq([60, 62, 64, 65, 67, 69, 71, 72]), "right")
    assert all(x in (1, 2, 3, 4, 5) for x in f)
    assert f[0] == 1
    assert 1 in f[2:6]  # phải luồn ngón cái ở giữa gam


def test_chord_fingers_monotonic():
    notes = [RawNote(m, 0.0, 1.0, 0.8) for m in (60, 64, 67)] + [RawNote(m, 1.0, 1.0, 0.8) for m in (48, 52, 55)]
    rh = suggest_fingering(notes[:3], "right")
    lh = suggest_fingering(notes[3:], "left")
    assert rh[0] < rh[1] < rh[2]
    assert lh[0] > lh[1] > lh[2]


def test_more_than_five_notes():
    notes = [RawNote(m, 0.0, 1.0, 0.8) for m in (60, 62, 64, 65, 67, 69)]
    f = suggest_fingering(notes, "right")
    assert f.count(None) == 1 and f[0] is None


# ---------- melody ----------
def test_skyline():
    notes = [RawNote(48, 0, 1, 0.5), RawNote(72, 0.01, 0.5, 0.8), RawNote(55, 0.5, 0.5, 0.5), RawNote(74, 0.5, 0.5, 0.8)]
    mel = skyline_melody(notes)
    assert [n.midi for n in mel] == [72, 74]


def test_skyline_skips_notes_under_sustained_melody():
    notes = [RawNote(76, 0, 2.0, 0.8), RawNote(60, 0.5, 0.5, 0.5), RawNote(77, 2.0, 0.5, 0.8)]
    assert [n.midi for n in skyline_melody(notes)] == [76, 77]


def test_drop_low_outliers_removes_isolated_bass_notes():
    notes = [RawNote(p, i * 0.5, 0.5, 0.8) for i, p in enumerate([72, 74, 38, 76, 77, 41, 76, 74])]
    assert [n.midi for n in drop_low_outliers(notes)] == [72, 74, 76, 77, 76, 74]


def test_drop_low_outliers_keeps_octave_leap_and_short_input():
    leap = [RawNote(p, i * 0.5, 0.5, 0.8) for i, p in enumerate([72, 60, 72, 74])]
    assert [n.midi for n in drop_low_outliers(leap)] == [72, 60, 72, 74]
    assert [n.midi for n in drop_low_outliers([RawNote(72, 0, 1, 0.8), RawNote(30, 1, 1, 0.8)])] == [72, 30]


def test_segment_f0():
    hop = 0.01
    a4 = [440.0] * 50
    gap = [0.0] * 10
    c5 = [523.25] * 25 + [600.0] * 2 + [523.25] * 23  # 2 khung lỗi giữa nốt
    f0 = np.array(a4 + gap + c5)
    notes = segment_f0_to_notes(f0, hop)
    assert [n.midi for n in notes] == [69, 72]
    assert notes[0].start == pytest.approx(0.0)
    assert notes[0].duration == pytest.approx(0.5, abs=0.03)
    assert notes[1].start == pytest.approx(0.6, abs=0.03)


def test_segment_f0_confidence_threshold():
    f0 = np.array([440.0] * 30)
    conf = np.array([0.1] * 30)
    assert segment_f0_to_notes(f0, 0.01, confidence=conf) == []

"""Hồi quy: đoạn chỉ có một nốt từng bị gán nhầm hợp âm đứng đầu danh sách (F đơn → "C#").
Phát hiện khi import MIDI "Twinkle Twinkle Little Star" qua server (2026-09-13)."""

from pianoai_analyzer.theory.chords import recognize_chords
from pianoai_analyzer.theory.notes import RawNote

BEAT = 0.6


def _block(pcs_midi: list[int], beat_index: int, beats: int = 2) -> list[RawNote]:
    return [RawNote(midi=m, start=beat_index * BEAT, duration=beats * BEAT, velocity=0.7) for m in pcs_midi]


def test_single_note_segment_prefers_chord_rooted_on_that_note():
    # C (C,G) - F (chỉ F) - C (C,E): đoạn giữa không được thành C#
    notes = _block([48, 55], 0) + _block([53], 2) + _block([48, 52], 4)
    beats = [i * BEAT for i in range(7)]
    labels = [s.label for s in recognize_chords(notes, beats, end_time=6 * BEAT)]
    assert "C#" not in labels
    assert labels == ["C", "F", "C"]


def test_open_fifth_still_major_on_root():
    notes = _block([50, 57], 0, beats=4)  # D + A
    beats = [i * BEAT for i in range(5)]
    labels = [s.label for s in recognize_chords(notes, beats, end_time=4 * BEAT)]
    assert labels == ["D"]

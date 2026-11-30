import pytest

from pianoai_analyzer.theory.chords import (
    ChordConfig,
    ChordSymbol,
    parse_chord_label,
    recognize_chords,
    voice_chord,
)
from pianoai_analyzer.theory.notes import RawNote

from conftest import BEAT, make_progression


def labels(segs):
    return [s.label for s in segs]


def test_progression_c_am_f_g(progression_beats):
    segs = recognize_chords(make_progression(False), progression_beats, end_time=8.0)
    assert labels(segs) == ["C", "Am", "F", "G"]
    assert [round(s.start, 3) for s in segs] == [0.0, 2.0, 4.0, 6.0]
    assert segs[-1].end == pytest.approx(8.0)


def test_progression_bar_segments(progression_beats):
    segs = recognize_chords(make_progression(True), progression_beats, end_time=8.0,
                            config=ChordConfig(segment="bar"), downbeats=[0, 2, 4, 6])
    assert labels(segs) == ["C", "Am", "F", "G"]


def _block(pcs_midi, start, dur=BEAT):
    return [RawNote(m, start, dur, 0.8) for m in pcs_midi]


def test_seventh_chords():
    beats = [i * BEAT for i in range(13)]
    notes = _block([48, 52, 55, 58], 0, 4 * BEAT) + _block([50, 53, 57, 60], 2.0, 4 * BEAT) + _block([48, 52, 55, 59], 4.0, 4 * BEAT)
    assert labels(recognize_chords(notes, beats, end_time=6.0)) == ["C7", "Dm7", "Cmaj7"]


def test_hmm_smooths_single_beat_noise():
    beats = [i * BEAT for i in range(5)]
    notes = _block([48, 52, 55], 0) + _block([48, 52, 55], BEAT) + _block([52, 55, 59], 2 * BEAT) + _block([48, 52, 55], 3 * BEAT)
    assert labels(recognize_chords(notes, beats, end_time=2.0)) == ["C"]
    no_smooth = ChordConfig(self_transition=1 / 61)
    assert labels(recognize_chords(notes, beats, end_time=2.0, config=no_smooth)) == ["C", "Em", "C"]


def test_silence_gives_no_chord():
    beats = [i * BEAT for i in range(13)]
    notes = _block([48, 52, 55], 0, 4 * BEAT) + _block([43, 47, 50], 4.0, 4 * BEAT)
    assert labels(recognize_chords(notes, beats, end_time=6.0)) == ["C", "N", "G"]


def test_slash_bass():
    beats = [i * BEAT for i in range(5)]
    notes = _block([52, 55, 60, 64], 0, 4 * BEAT)
    assert labels(recognize_chords(notes, beats, end_time=2.0, config=ChordConfig(slash=True))) == ["C/E"]
    assert labels(recognize_chords(notes, beats, end_time=2.0)) == ["C"]


def test_parse_and_voice():
    assert parse_chord_label("N") is None
    assert parse_chord_label("Am") == ChordSymbol(9, "min")
    assert parse_chord_label("Bbmaj7") == ChordSymbol(10, "maj7")
    assert parse_chord_label("F#m7") == ChordSymbol(6, "m7")
    assert parse_chord_label("C/E") == ChordSymbol(0, "maj", 4)
    assert voice_chord(ChordSymbol(0, "maj")) == [48, 52, 55]
    assert voice_chord(ChordSymbol(7, "7")) == [55, 59, 62, 65]
    assert voice_chord(ChordSymbol(0, "maj", 4)) == [40, 48, 52, 55]
    with pytest.raises(ValueError):
        parse_chord_label("Csus4")

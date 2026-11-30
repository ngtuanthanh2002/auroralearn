import numpy as np
import pytest

mir_eval = pytest.importorskip("mir_eval")

from pianoai_analyzer.eval.metrics import (  # noqa: E402
    NoteSpan,
    chord_label_to_harte,
    eval_beats,
    eval_chords,
    eval_melody,
    eval_transcription,
    evaluate_song,
    notes_to_f0,
)
from pianoai_analyzer.export import write_midi, write_song_json  # noqa: E402
from pianoai_analyzer.theory.pipeline import build_song_from_notes  # noqa: E402

from conftest import make_progression  # noqa: E402


def test_harte_conversion():
    assert chord_label_to_harte("C") == "C:maj"
    assert chord_label_to_harte("Am") == "A:min"
    assert chord_label_to_harte("G7") == "G:7"
    assert chord_label_to_harte("Cmaj7") == "C:maj7"
    assert chord_label_to_harte("Dm7") == "D:min7"
    assert chord_label_to_harte("Bbm") == "Bb:min"
    assert chord_label_to_harte("C/E") == "C:maj/3"
    assert chord_label_to_harte("N") == "N"


def test_perfect_scores():
    beats = list(np.arange(0, 20, 0.5))
    assert eval_beats(beats, beats)["beat_f_measure"] == pytest.approx(1.0)
    notes = [NoteSpan(60 + i, i * 0.5, i * 0.5 + 0.5) for i in range(10)]
    m = eval_melody(notes, notes)
    assert m["melody_raw_pitch_accuracy"] == pytest.approx(1.0)
    assert m["melody_overall_accuracy"] == pytest.approx(1.0)
    t = eval_transcription(notes, notes)
    assert t["note_onset_f1"] == pytest.approx(1.0)
    iv = np.array([[0.0, 2.0], [2.0, 4.0]])
    c = eval_chords(iv, ["C:maj", "A:min"], iv, ["C:maj", "A:min"])
    assert c["chord_mirex"] == pytest.approx(1.0) and c["chord_majmin"] == pytest.approx(1.0)


def test_octave_error_affects_rpa_not_rca():
    ref = [NoteSpan(60, 0.0, 1.0)]
    est = [NoteSpan(72, 0.0, 1.0)]
    m = eval_melody(ref, est)
    assert m["melody_raw_pitch_accuracy"] < 0.1
    assert m["melody_raw_chroma_accuracy"] == pytest.approx(1.0)


def test_notes_to_f0_takes_highest():
    t, f = notes_to_f0([NoteSpan(60, 0, 0.1), NoteSpan(69, 0, 0.1)], hop=0.01)
    assert f[0] == pytest.approx(440.0)
    assert f[-1] == 0.0


def test_evaluate_song_end_to_end(tmp_path):
    song = build_song_from_notes(make_progression(True), song_id="e2e", title="T", source="midi", bpm=120, melody_track="rh")
    pred = write_song_json(song, tmp_path / "song.json")
    ref_mid = write_midi(song, tmp_path / "ref.mid")
    lab = tmp_path / "ref.lab"
    lab.write_text("0.0 2.0 C:maj\n2.0 4.0 A:min\n4.0 6.0 F:maj\n6.0 8.0 G:maj\n", encoding="utf-8")
    beats_txt = tmp_path / "beats.txt"
    beats_txt.write_text("\n".join(str(b) for b in song.beats), encoding="utf-8")
    r = evaluate_song(pred, ref_midi=ref_mid, ref_melody_track="melody", ref_lab=lab, ref_beats=beats_txt)
    assert r["chord_majmin"] == pytest.approx(1.0)
    assert r["note_onset_f1"] == pytest.approx(1.0)
    assert r["melody_raw_pitch_accuracy"] == pytest.approx(1.0)
    assert "beat_f_measure" in r

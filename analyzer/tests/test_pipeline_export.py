import json
import subprocess
import sys
from pathlib import Path

import pytest

from pianoai_analyzer.export import song_to_json_dict, write_midi, write_musicxml, write_song_json
from pianoai_analyzer.schema import AnalysisInfo, ChordEvent, Song
from pianoai_analyzer.theory.arrange import arrange_piano, fit_to_range, guitar_events
from pianoai_analyzer.theory.notes import RawNote
from pianoai_analyzer.theory.pipeline import RawNote as PipelineRawNote
from pianoai_analyzer.theory.pipeline import build_song_from_notes

from conftest import make_progression

ANALYZER_ROOT = Path(__file__).resolve().parents[1]


def _all_ids(song: Song) -> list[str]:
    ids = [n.id for t in song.tracks for n in t.notes]
    ids += [n.id for a in song.arrangements.piano.values() for n in a.notes]
    return ids


def test_rawnote_contract_reexported():
    assert PipelineRawNote is RawNote
    n = PipelineRawNote(midi=60, start=0.0, duration=1.0, velocity=0.5)
    assert n.track is None


def test_build_song_with_bpm(progression_notes):
    song = build_song_from_notes(progression_notes, song_id="s1", title="Test", source="midi", bpm=120, melody_track="rh")
    assert isinstance(song, Song)
    assert [c.label for c in song.chords] == ["C", "Am", "F", "G"]
    assert song.meta.key == "C"
    assert song.meta.bpm == pytest.approx(120)
    assert song.meta.timeSignature == (4, 4)
    assert song.meta.durationSec == pytest.approx(8.0)
    assert song.downbeats[:4] == [0.0, 2.0, 4.0, 6.0]
    assert set(song.downbeats) <= set(song.beats)
    ids = _all_ids(song)
    assert len(ids) == len(set(ids))
    roles = {t.role: t for t in song.tracks}
    assert len(roles["melody"].notes) == 16 and len(roles["accompaniment"].notes) == 12
    assert all(n.hand == "right" for n in roles["melody"].notes)
    assert all(n.hand == "left" for n in roles["accompaniment"].notes)
    assert all(n.finger in (1, 2, 3, 4, 5) for n in roles["melody"].notes)
    assert set(song.arrangements.piano) == {"easy", "normal", "hard"}
    assert [g.label for g in song.arrangements.guitar] == ["C", "Am", "F", "G"]
    assert all(g.shape is None and g.strum == "D-DU-UDU" for g in song.arrangements.guitar)
    assert song.analysis is None  # không có cảnh báo


def test_build_song_single_track_without_tempo():
    notes = make_progression(with_tracks=False)
    song = build_song_from_notes(notes, song_id="s2", title="T", source="audio")
    assert song.analysis is not None
    assert any("độ tin cậy thấp" in w for w in song.analysis.warnings)
    assert song.meta.bpm == pytest.approx(120, abs=2)
    mel = next(t for t in song.tracks if t.role == "melody")
    assert [n.midi for n in mel.notes][:4] == [72, 76, 79, 76]


def test_build_song_with_beats_downbeats_and_analysis():
    notes = make_progression(True)
    beats = [0.0, 0.5, 1.0, 1.5, 2.0, 2.52, 3.04, 3.56, 4.08, 4.6, 5.1, 5.6, 6.1, 6.6, 7.1, 7.6]
    downbeats = [0.0, 2.0, 4.08, 6.1]
    info = AnalysisInfo(pipelineVersion="x", models={"beat": "beat_this"}, warnings=["w0"])
    song = build_song_from_notes(notes, song_id="s3", title="T", source="audio", beats=beats,
                                 downbeats=downbeats, melody_track="rh", analysis=info, artist="A")
    assert song.meta.timeSignature == (4, 4)
    assert song.analysis.warnings[0] == "w0"
    assert song.analysis.models == {"beat": "beat_this"}
    assert song.beats[:len(beats)] == beats
    assert set(song.downbeats) <= set(song.beats)


def test_irregular_downbeats_are_rebuilt_from_beats():
    notes = make_progression(True)
    beats = [i * 0.5 for i in range(16)]
    downbeats = [0.0, 0.5, 1.0, 2.0, 2.5, 3.0, 4.0, 4.5]  # phần lớn ô chỉ có 1 phách (lỗi downbeat gặp khi chạy thật)
    song = build_song_from_notes(notes, song_id="s4", title="T", source="audio", beats=beats,
                                 downbeats=downbeats, melody_track="rh")
    assert song.meta.timeSignature == (2, 4)
    assert any("Downbeat không đều" in w for w in song.analysis.warnings)
    assert set(song.downbeats) <= set(song.beats)
    assert song.downbeats[:3] == [0.0, 1.0, 2.0]


def test_build_song_with_given_chords_keeps_labels_and_revoices():
    notes = make_progression(True)
    given = [
        ChordEvent(start=0.0, end=4.0, label="F", midi=[1]),  # midi cũ sai (editor chỉ đổi nhãn)
        ChordEvent(start=4.0, end=8.0, label="Xyz", midi=[]),
    ]
    song = build_song_from_notes(notes, song_id="s5", title="T", source="midi", bpm=120, melody_track="rh", chords=given)
    assert [c.label for c in song.chords] == ["F", "Xyz"]
    assert song.chords[0].midi == [53, 57, 60]
    assert song.chords[1].midi == []
    assert any("Xyz" in w for w in song.analysis.warnings)
    left = [n for n in song.arrangements.piano["easy"].notes if n.hand == "left" and n.start < 4.0]
    assert left and all(n.midi % 12 in {5, 9, 0} for n in left)


def test_empty_notes():
    song = build_song_from_notes([], song_id="e", title="Empty", source="audio", bpm=100)
    assert song.tracks == [] and song.chords == []
    assert song.analysis is not None


def test_arrangements_content(progression_beats):
    song = build_song_from_notes(make_progression(True), song_id="s", title="T", source="midi", bpm=120, melody_track="rh")
    easy = song.arrangements.piano["easy"].notes
    normal = song.arrangements.piano["normal"].notes
    hard = song.arrangements.piano["hard"].notes
    assert [n.midi for n in easy if n.hand == "left"] == [48, 57, 53, 55]
    assert all(60 <= n.midi <= 84 for n in easy if n.hand == "right")
    lh_normal = [n for n in normal if n.hand == "left"]
    assert len(lh_normal) == 16 * 3
    assert sorted({n.midi % 12 for n in lh_normal if n.start < 0.5}) == [0, 4, 7]
    lh_hard = [n for n in hard if n.hand == "left"]
    assert len(lh_hard) == 32
    assert [n.midi for n in lh_hard[:4]] == [48, 55, 52, 55]  # Alberti C: gốc-5-3-5
    for arr in (easy, normal, hard):
        assert all(n.duration > 0 for n in arr)
        assert all(n.finger in (None, 1, 2, 3, 4, 5) for n in arr)


def test_fit_to_range_and_guitar():
    notes = fit_to_range([RawNote(40, 0, 1, 1), RawNote(47, 1, 1, 1)])
    assert all(60 <= n.midi <= 84 for n in notes)
    assert guitar_events([], (3, 4)) == []


def test_json_strips_none(tmp_path, progression_notes):
    song = build_song_from_notes(progression_notes, song_id="j", title="T", source="midi", bpm=120, melody_track="rh")
    d = song_to_json_dict(song)
    assert "artist" not in d["meta"]
    assert "analysis" not in d
    assert "shape" in d["arrangements"]["guitar"][0] and d["arrangements"]["guitar"][0]["shape"] is None
    p = write_song_json(song, tmp_path / "song.json")
    again = Song.model_validate(json.loads(p.read_text(encoding="utf-8")))
    assert again == song


def test_midi_and_musicxml_export(tmp_path, progression_notes):
    import pretty_midi
    from music21 import converter

    song = build_song_from_notes(progression_notes, song_id="x", title="T", source="midi", bpm=120, melody_track="rh")
    midi_path = write_midi(song, tmp_path / "song.mid")
    pm = pretty_midi.PrettyMIDI(str(midi_path))
    assert sum(len(i.notes) for i in pm.instruments) == 28
    xml_path = write_musicxml(song, tmp_path / "song.musicxml", difficulty="normal")
    score = converter.parse(str(xml_path))
    assert len(score.parts) == 2
    assert len(score.flatten().notes) > 0


def test_light_import_has_no_heavy_modules():
    code = (
        "import sys\n"
        "import pianoai_analyzer, pianoai_analyzer.schema, pianoai_analyzer.export\n"
        "import pianoai_analyzer.theory.pipeline, pianoai_analyzer.theory.arrange\n"
        "heavy = {'torch','torchaudio','tensorflow','demucs','basic_pitch','beat_this','torchcrepe','onnxruntime','librosa','mir_eval'}\n"
        "bad = sorted(m for m in sys.modules if m.split('.')[0] in heavy)\n"
        "print(bad)\n"
        "sys.exit(1 if bad else 0)\n"
    )
    r = subprocess.run([sys.executable, "-c", code], cwd=ANALYZER_ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr

import io

import pretty_midi
import pytest
from music21 import chord, meter, note, stream, tempo

from app.services.analyzer_bridge import analyzer_available
from app.services.importer import choose_melody_track, parse_midi, parse_musicxml
from tests.conftest import bearer, register


def make_midi_bytes() -> bytes:
    """MIDI tổng hợp: 3/4, 90 bpm, 2 track có nốt + 1 track trống + 1 track bộ gõ."""
    pm = pretty_midi.PrettyMIDI(initial_tempo=90.0)
    pm.time_signature_changes.append(pretty_midi.TimeSignature(3, 4, 0.0))
    beat = 60.0 / 90.0
    lh = pretty_midi.Instrument(program=0, name="Bass")
    rh = pretty_midi.Instrument(program=0, name="Right Hand")
    drums = pretty_midi.Instrument(program=0, is_drum=True, name="Drums")
    empty = pretty_midi.Instrument(program=0, name="Empty")
    for i in range(9):
        rh.notes.append(pretty_midi.Note(velocity=100, pitch=60 + i, start=i * beat, end=(i + 1) * beat))
    lh.notes.append(pretty_midi.Note(velocity=64, pitch=48, start=0.0, end=3 * beat))
    drums.notes.append(pretty_midi.Note(velocity=80, pitch=36, start=0.0, end=0.1))
    pm.instruments += [lh, rh, drums, empty]
    buf = io.BytesIO()
    pm.write(buf)
    return buf.getvalue()


def test_parse_midi():
    imported = parse_midi(make_midi_bytes())
    assert imported.track_names == ["Bass", "Right Hand"]
    assert len(imported.notes) == 10
    assert imported.time_signature == (3, 4)
    assert imported.bpm == 90.0
    assert imported.downbeats[:3] == pytest.approx([0.0, 2.0, 4.0], abs=1e-4)
    assert imported.beats[:4] == pytest.approx([0.0, 2 / 3, 4 / 3, 2.0], abs=1e-4)
    bass = [n for n in imported.notes if n.track == "Bass"]
    assert bass[0].velocity == pytest.approx(64 / 127)
    assert bass[0].duration == pytest.approx(2.0, abs=1e-4)
    assert choose_melody_track(imported.track_names) == "Right Hand"


def test_choose_melody_track():
    assert choose_melody_track(["Piano LH", "Piano RH"]) == "Piano RH"
    assert choose_melody_track(["Strings", "Melody"]) == "Melody"
    assert choose_melody_track(["Piano", "Strings"]) is None


def test_parse_midi_invalid():
    from app.services.importer import ScoreImportError

    with pytest.raises(ScoreImportError):
        parse_midi(b"not a midi file")


def test_parse_musicxml(tmp_path):
    s = stream.Score()
    p = stream.Part()
    p.partName = "Treble"
    p.insert(0, tempo.MetronomeMark(number=120))
    p.insert(0, meter.TimeSignature("3/4"))
    p.insert(0, note.Note("C4", quarterLength=1))
    p.insert(1, chord.Chord(["E4", "G4"], quarterLength=2))
    p.insert(3, note.Note("F4", quarterLength=4))  # vắt qua vạch nhịp -> tie
    s.insert(0, p)
    path = tmp_path / "t.musicxml"
    s.write("musicxml", fp=str(path))

    imported = parse_musicxml(path.read_bytes(), ".musicxml")
    got = [(n.midi, n.start, n.duration) for n in imported.notes]
    assert got == [(60, 0.0, 0.5), (64, 0.5, 1.0), (67, 0.5, 1.0), (65, 1.5, 2.0)]
    assert imported.track_names == ["Treble"]
    assert imported.time_signature == (3, 4)
    assert imported.bpm == 120.0
    assert imported.downbeats == [0.0, 1.5, 3.0]
    assert imported.beats == [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0]


def test_import_endpoint_rejects_extension(client):
    token = register(client)
    r = client.post("/api/songs/import", headers=bearer(token), files={"file": ("a.txt", b"hello", "text/plain")}, data={"rightsConfirmed": "true"})
    assert r.status_code == 415


@pytest.mark.skipif(analyzer_available(), reason="analyzer đã có -> kiểm bằng test tích hợp bên dưới")
def test_import_endpoint_without_analyzer_returns_503(client):
    token = register(client)
    r = client.post(
        "/api/songs/import", headers=bearer(token), files={"file": ("x.mid", make_midi_bytes(), "audio/midi")}, data={"rightsConfirmed": "true"}
    )
    assert r.status_code == 503


def test_import_endpoint_with_analyzer(client):
    pytest.importorskip("pianoai_analyzer.theory.pipeline")
    token = register(client)
    r = client.post(
        "/api/songs/import",
        headers=bearer(token),
        files={"file": ("waltz.mid", make_midi_bytes(), "audio/midi")},
        data={"title": "Waltz thử", "rightsConfirmed": "true"},
    )
    assert r.status_code == 201, r.text
    song = r.json()
    assert song["meta"]["title"] == "Waltz thử"
    assert song["meta"]["source"] == "midi"
    assert song["meta"]["timeSignature"] == [3, 4]
    assert sum(len(t["notes"]) for t in song["tracks"]) == 10
    assert client.get(f"/api/songs/{song['id']}", headers=bearer(token)).status_code == 200

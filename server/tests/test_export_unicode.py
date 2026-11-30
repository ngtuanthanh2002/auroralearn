"""Hồi quy: xuất MIDI lỗi 500 với tên track tiếng Việt (mido mã hoá meta bằng latin-1)."""

import io

import pretty_midi

from app.services.exporter import midi_safe_name, song_to_midi_bytes, song_to_musicxml_bytes
from app.song_schema import Song


def _song() -> Song:
    return Song.model_validate(
        {
            "schemaVersion": 1,
            "id": "s-vi",
            "meta": {"title": "Bài tiếng Việt", "source": "midi", "durationSec": 2.0, "bpm": 120, "timeSignature": [4, 4]},
            "beats": [0.0, 0.5, 1.0, 1.5],
            "downbeats": [0.0],
            "tracks": [
                {
                    "id": "melody",
                    "name": "Giai điệu",
                    "role": "melody",
                    "notes": [{"id": "n1", "midi": 60, "start": 0.0, "duration": 0.5, "velocity": 0.8}],
                },
                {
                    "id": "accompaniment",
                    "name": "Đệm",
                    "role": "accompaniment",
                    "notes": [{"id": "n2", "midi": 48, "start": 0.0, "duration": 1.0, "velocity": 0.6}],
                },
            ],
            "chords": [],
            "arrangements": {"piano": {}, "guitar": []},
        }
    )


def test_midi_safe_name():
    assert midi_safe_name("Giai điệu") == "Giai dieu"
    assert midi_safe_name("Đệm") == "Dem"
    assert midi_safe_name("日本語", "melody") == "melody"


def test_export_midi_with_vietnamese_track_names():
    data = song_to_midi_bytes(_song())
    pm = pretty_midi.PrettyMIDI(io.BytesIO(data))
    assert [i.name for i in pm.instruments] == ["Giai dieu", "Dem"]


def test_export_musicxml_with_vietnamese_names():
    xml = song_to_musicxml_bytes(_song()).decode("utf-8")
    assert "Giai điệu" in xml

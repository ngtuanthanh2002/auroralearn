"""Bản nhạc piano hai khuông theo bản phối (khách 19.09.26: app tạo sheet và dạy theo sheet)."""

import io

from music21 import clef, converter

from app.services.exporter import song_to_piano_sheet_bytes
from app.song_schema import Song
from tests.test_export_unicode import _song


def _song_with_arrangement() -> Song:
    s = _song().model_dump(mode="json")
    s["arrangements"]["piano"] = {
        "easy": {
            "difficulty": "easy",
            "notes": [
                {"id": "r1", "midi": 64, "start": 0.0, "duration": 0.5, "velocity": 0.8, "hand": "right", "finger": 3},
                {"id": "r2", "midi": 67, "start": 0.5, "duration": 0.5, "velocity": 0.8, "hand": "right", "finger": 5},
                {"id": "l1", "midi": 48, "start": 0.0, "duration": 1.0, "velocity": 0.6, "hand": "left", "finger": 5},
            ],
        }
    }
    return Song.model_validate(s)


def _parse(data: bytes):
    return converter.parse(io.BytesIO(data).read(), format="musicxml")


def test_two_staves_treble_and_bass_from_arrangement():
    score = _parse(song_to_piano_sheet_bytes(_song_with_arrangement(), "easy"))
    parts = list(score.parts)
    assert len(parts) == 2
    assert isinstance(parts[0].recurse().getElementsByClass(clef.Clef).first(), clef.TrebleClef)
    assert isinstance(parts[1].recurse().getElementsByClass(clef.Clef).first(), clef.BassClef)
    right = [p.midi for n in parts[0].recurse().notes for p in n.pitches]
    left = [p.midi for n in parts[1].recurse().notes for p in n.pitches]
    assert right == [64, 67]
    assert left == [48]


def test_falls_back_to_tracks_and_splits_by_middle_c():
    """Không có bản phối độ khó đó: dùng nốt của các track, tách tay theo Đô giữa."""
    score = _parse(song_to_piano_sheet_bytes(_song(), "hard"))
    parts = list(score.parts)
    assert [p.midi for n in parts[0].recurse().notes for p in n.pitches] == [60]
    assert [p.midi for n in parts[1].recurse().notes for p in n.pitches] == [48]


def test_no_explicit_natural_signs_and_key_signature():
    """Sheet 19.09.26: gần như mọi nốt mang dấu bình thừa, không có hóa biểu."""
    s = _song_with_arrangement().model_dump(mode="json")
    s["meta"]["key"] = "C major"
    xml = song_to_piano_sheet_bytes(Song.model_validate(s), "easy").decode("utf-8")
    assert "<accidental>natural</accidental>" not in xml
    assert "<key>" in xml and "<fifths>0</fifths>" in xml


def test_readable_durations_no_triple_dots():
    """Trường độ lẻ (3.75 phách) phải làm tròn về trường độ chuẩn, không ra nốt chấm ba."""
    s = _song_with_arrangement().model_dump(mode="json")
    # 120 BPM, lưới phách 0.5 s: 1.875 s = 3.75 nốt đen
    s["beats"] = [i * 0.5 for i in range(16)]
    s["meta"]["durationSec"] = 8.0
    s["arrangements"]["piano"]["easy"]["notes"] = [
        {"id": "l1", "midi": 48, "start": 0.0, "duration": 1.875, "velocity": 0.6, "hand": "left", "finger": 5},
        {"id": "l2", "midi": 43, "start": 2.0, "duration": 1.9, "velocity": 0.6, "hand": "left", "finger": 5},
    ]
    score = _parse(song_to_piano_sheet_bytes(Song.model_validate(s), "easy"))
    lengths = [n.quarterLength for n in score.parts[0].recurse().notes]
    assert all(float(q) in (0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0) for q in lengths), lengths
    assert all(n.duration.dots <= 1 for n in score.parts[0].recurse().notes)

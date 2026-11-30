"""Quy ước số phách mỗi ô nhịp và số chỉ nhịp (2026-09-21)."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from pianoai_analyzer.schema import SongMeta
from pianoai_analyzer.theory.notes import RawNote
from pianoai_analyzer.theory.pipeline import build_song_from_notes
from pianoai_analyzer.theory.quantize import grid_beats_per_bar


def test_so_phach_moi_o():
    assert [grid_beats_per_bar(ts) for ts in [(2, 4), (3, 4), (4, 4), (6, 8), (9, 8), (12, 8), (6, 4), (3, 8)]] == [
        2, 3, 4, 2, 3, 4, 2, 3,
    ]


@pytest.mark.parametrize("ts", [(4, 0), (0, 4), (-3, 4), (4, 3), (100, 4)])
def test_so_chi_nhip_sai_bi_tu_choi(ts):
    with pytest.raises(ValidationError):
        SongMeta(title="x", source="midi", durationSec=1, bpm=120, timeSignature=ts)


def test_so_chi_nhip_sai_tu_file_nhap_thi_bo_qua():
    raw = [RawNote(midi=60 + i % 5, start=i * 0.5, duration=0.4, velocity=0.8) for i in range(16)]
    song = build_song_from_notes(raw, song_id="x", title="x", source="musicxml", beats=[i * 0.5 for i in range(16)],
                                 time_signature=(4, 0))
    assert tuple(song.meta.timeSignature) == (4, 4)  # không có phách mạnh để suy -> mặc định 4/4
    assert any("không hợp lệ" in w for w in song.analysis.warnings)


def test_sau_phach_moi_o_thanh_nhip_6_8_va_so_o_dung():
    """Beat 0,25 giây, phách mạnh mỗi 6 beat (4 ô): trước đây ra (6, 4) và bản nhạc xuất 12 ô."""
    beats = [i * 0.25 for i in range(25)]
    downbeats = [beats[i] for i in range(0, 25, 6)]
    raw = [RawNote(midi=60 + (i % 3), start=i * 0.25, duration=0.2, velocity=0.8) for i in range(24)]
    song = build_song_from_notes(raw, song_id="x", title="x", source="audio", beats=beats, downbeats=downbeats)
    assert tuple(song.meta.timeSignature) == (6, 8)
    # Mỗi ô nhịp đúng 2 phách của lưới mới (phách = nốt đen chấm dôi = 3 nhịp cũ).
    db = song.downbeats
    for a, b in zip(db, db[1:]):
        inside = [x for x in song.beats if a - 1e-6 <= x < b - 1e-6]
        assert len(inside) == 2, (a, b, inside)
    assert abs(song.beats[1] - song.beats[0] - 0.75) < 1e-6

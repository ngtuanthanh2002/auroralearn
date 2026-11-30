"""Gọi `pianoai_analyzer.theory.pipeline.build_song_from_notes` (import lazy).

Hợp đồng (do agent analyzer cung cấp - CẦN KIỂM LẠI khi analyzer hoàn tất):
    RawNote(midi:int, start:float, duration:float, velocity:float(0..1), track:str|None=None)
    build_song_from_notes(notes, *, song_id, title, source, beats=None, downbeats=None,
        time_signature=None, bpm=None, artist=None, melody_track=None, analysis=None) -> Song
"""

from __future__ import annotations

import importlib.util
from typing import Optional

from app.services.importer import ImportedScore, choose_melody_track
from app.song_schema import Song


class AnalyzerUnavailable(RuntimeError):
    pass


def analyzer_available() -> bool:
    try:
        return importlib.util.find_spec("pianoai_analyzer.theory.pipeline") is not None
    except (ImportError, ValueError):
        return False


def build_song(
    imported: ImportedScore,
    *,
    song_id: str,
    title: str,
    source: str,
    artist: Optional[str] = None,
) -> Song:
    try:
        from pianoai_analyzer.theory.pipeline import RawNote, build_song_from_notes
    except ImportError as e:
        raise AnalyzerUnavailable(
            "Chưa có module pianoai_analyzer.theory.pipeline - không dựng được Song từ nốt"
        ) from e

    raw = [
        RawNote(midi=n.midi, start=n.start, duration=n.duration, velocity=n.velocity, track=n.track)
        for n in imported.notes
    ]
    song = build_song_from_notes(
        raw,
        song_id=song_id,
        title=title,
        source=source,
        beats=imported.beats or None,
        downbeats=imported.downbeats or None,
        time_signature=imported.time_signature,
        bpm=imported.bpm,
        artist=artist,
        melody_track=choose_melody_track(imported.track_names),
    )
    # Validate lại theo schema dùng chung (phòng khi analyzer trả object khác lớp).
    return Song.model_validate(song.model_dump(mode="json"))


def rearrange_song(song: Song) -> Song:
    """Dựng lại bản phối piano (dễ/vừa/khó) và guitar từ dữ liệu gốc (tracks) + hợp âm hiện có của bài.

    CHỈ thay `arrangements`; tracks, hợp âm, beat, meta, analysis giữ nguyên (không lượng tử hoá lại, không đổi ngón
    người dùng đã sửa trong dữ liệu gốc). Bài chưa có hợp âm thì để pipeline tự nhận dạng.
    """
    try:
        from pianoai_analyzer.theory.pipeline import RawNote, build_song_from_notes
    except ImportError as e:
        raise AnalyzerUnavailable(
            "Chưa có module pianoai_analyzer.theory.pipeline - không dựng được bản phối"
        ) from e

    raw = [
        RawNote(midi=n.midi, start=n.start, duration=n.duration, velocity=n.velocity, track=t.id)
        for t in song.tracks
        for n in t.notes
    ]
    if not raw:
        raise ValueError("Bài chưa có nốt nào trong dữ liệu gốc để phối lại")
    melody_track = next((t.id for t in song.tracks if t.role == "melody"), None)
    rebuilt = build_song_from_notes(
        raw,
        song_id=song.id,
        title=song.meta.title,
        source=song.meta.source,
        beats=song.beats or None,
        downbeats=song.downbeats or None,
        time_signature=(int(song.meta.timeSignature[0]), int(song.meta.timeSignature[1])),
        bpm=song.meta.bpm,
        artist=song.meta.artist,
        melody_track=melody_track,
        chords=song.chords or None,
    )
    merged = song.model_copy(update={"arrangements": rebuilt.arrangements})
    return Song.model_validate(merged.model_dump(mode="json"))

"""Xuất Song → JSON / MIDI (pretty_midi) / MusicXML (music21).

Chỉ phụ thuộc thư viện lõi nhẹ (pretty_midi, music21 import bên trong hàm) - server dùng được.
API đã kiểm tra trong venv: pretty_midi 0.2.11.post0 (PrettyMIDI(initial_tempo=...),
Instrument(program, is_drum, name), Note(velocity, pitch, start, end), TimeSignature(numerator,
denominator, time), PrettyMIDI.write(filename)); music21 10.5.0 (Score/Part/Note/Chord, write('musicxml', fp)).
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np

from .schema import Song, SongNote
from .theory.quantize import time_to_beat


def song_to_json_dict(song: Song) -> dict[str, Any]:
    """Dump JSON, bỏ các field optional có giá trị None (TS khai báo `field?:`, không nhận null).

    Giữ nguyên `shape: null` của guitar vì TS khai báo `GuitarChordShape | null`.
    """
    data = song.model_dump(mode="json")

    def strip_notes(notes: list[dict[str, Any]]) -> None:
        for n in notes:
            for k in ("hand", "finger"):
                if n.get(k) is None:
                    n.pop(k, None)

    for t in data["tracks"]:
        strip_notes(t["notes"])
    for arr in data["arrangements"]["piano"].values():
        strip_notes(arr["notes"])
    for k in ("artist", "key"):
        if data["meta"].get(k) is None:
            data["meta"].pop(k, None)
    if data.get("analysis") is None:
        data.pop("analysis", None)
    return data


def write_song_json(song: Song, path: str | Path) -> Path:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(song_to_json_dict(song), ensure_ascii=False, indent=2), encoding="utf-8")
    return p


def _parts_for(song: Song, difficulty: str | None) -> list[tuple[str, str, list[SongNote], bool]]:
    """(tên hiển thị, tên ASCII cho MIDI, nốt, là_tay_phải/khóa Sol).

    Tên MIDI phải ASCII: mido/pretty_midi mã hóa meta track name bằng latin-1 (đã gặp
    UnicodeEncodeError với tên tiếng Việt) → dùng id track ("melody", "accompaniment") / "right", "left".
    """
    arr = song.arrangements.piano.get(difficulty) if difficulty else None  # type: ignore[arg-type]
    if arr is not None:
        rh = [n for n in arr.notes if n.hand != "left"]
        lh = [n for n in arr.notes if n.hand == "left"]
        return [("Tay phải", "right", rh, True), ("Tay trái", "left", lh, False)]
    return [(t.name, t.id.encode("ascii", "ignore").decode() or "track", t.notes, t.role == "melody") for t in song.tracks]


def song_to_pretty_midi(song: Song, difficulty: str | None = None):
    """Mỗi track (hoặc mỗi tay của bản phối `difficulty`) → một Instrument piano (program 0)."""
    import pretty_midi

    pm = pretty_midi.PrettyMIDI(initial_tempo=float(song.meta.bpm))
    num, den = song.meta.timeSignature
    pm.time_signature_changes.append(pretty_midi.TimeSignature(int(num), int(den), 0.0))
    for _, midi_name, notes, _ in _parts_for(song, difficulty):
        inst = pretty_midi.Instrument(program=0, is_drum=False, name=midi_name)
        for n in notes:
            vel = int(min(127, max(1, round(n.velocity * 127))))
            inst.notes.append(pretty_midi.Note(velocity=vel, pitch=int(n.midi), start=float(n.start), end=float(n.start + n.duration)))
        pm.instruments.append(inst)
    return pm


def write_midi(song: Song, path: str | Path, difficulty: str | None = None) -> Path:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    song_to_pretty_midi(song, difficulty).write(str(p))
    return p


def _m21_tonic(label: str) -> tuple[str, str]:
    """"Am" → ("A", "minor"); "Bb" → ("B-", "major") (music21 viết giáng bằng '-')."""
    mode = "minor" if label.endswith("m") else "major"
    tonic = label[:-1] if mode == "minor" else label
    return tonic.replace("b", "-") if len(tonic) > 1 else tonic, mode


def song_to_music21(song: Song, difficulty: str | None = "normal"):
    """Dựng music21 Score. Thời gian giây → quarterLength qua lưới beat (1 phách = 4/mẫu số nốt đen).

    Đơn giản hóa để ký âm đọc được: các nốt cùng onset gộp thành hợp âm; nốt bị cắt tại onset kế tiếp
    trong cùng bè (không dùng nhiều voice). Lưới làm tròn = 1/4 phách.
    """
    from music21 import chord, clef, key, meter, note, stream, tempo

    num, den = song.meta.timeSignature
    qpb = 4.0 / den
    quantum = qpb / 4.0
    beats = np.asarray(song.beats, dtype=float)  # một lần; list sẽ bị chép lại ở mỗi lần gọi time_to_beat
    origin = time_to_beat(song.downbeats[0], beats) if song.downbeats else 0.0

    def to_ql(t: float) -> float:
        return round(((time_to_beat(t, beats) - origin) * qpb) / quantum) * quantum

    parts_data = _parts_for(song, difficulty)
    all_offsets = [to_ql(n.start) for _, _, notes, _ in parts_data for n in notes]
    bar_ql = num * qpb
    shift = math.ceil(-min(all_offsets) / bar_ql) * bar_ql if all_offsets and min(all_offsets) < 0 else 0.0

    score = stream.Score()
    for part_idx, (name, _, notes, treble) in enumerate(parts_data):
        part = stream.Part()
        part.partName = name
        part.insert(0, clef.TrebleClef() if treble else clef.BassClef())
        part.insert(0, meter.TimeSignature(f"{num}/{den}"))
        if song.meta.key:
            tonic, mode = _m21_tonic(song.meta.key)
            part.insert(0, key.Key(tonic, mode))
        if part_idx == 0:
            part.insert(0, tempo.MetronomeMark(number=round(song.meta.bpm)))
        groups: dict[float, list[SongNote]] = {}
        for n in notes:
            groups.setdefault(to_ql(n.start) + shift, []).append(n)
        offsets = sorted(groups)
        for i, off in enumerate(offsets):
            g = groups[off]
            end_ql = max(to_ql(n.start + n.duration) for n in g) + shift
            dur = max(quantum, end_ql - off)
            if i + 1 < len(offsets):
                dur = min(dur, offsets[i + 1] - off)
            pitches = sorted({int(n.midi) for n in g})
            if len(pitches) == 1:
                el = note.Note()
                el.pitch.midi = pitches[0]
            else:
                el = chord.Chord(pitches)
            el.quarterLength = dur
            part.insert(off, el)
        score.insert(0, part)
    return score


def write_musicxml(song: Song, path: str | Path, difficulty: str | None = "normal") -> Path:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    song_to_music21(song, difficulty).write("musicxml", fp=str(p))
    return p

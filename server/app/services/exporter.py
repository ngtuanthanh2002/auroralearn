"""Xuất Song -> MIDI (pretty_midi) và MusicXML (music21) khi chưa có file gốc từ Kaggle.

MIDI: thời gian nốt (giây) giữ nguyên tuyệt đối; pretty_midi tự đổi sang tick theo `initial_tempo`.
MusicXML: đổi giây -> quarterLength theo lưới `song.beats` (nội suy tuyến tính), lượng tử hóa về
bội số 1/4 hoặc 1/3 phách đen. Giới hạn: một tempo mark duy nhất (meta.bpm); ô lấy đà không được
căn riêng; quy ước beat của nhịp kép (6/8...) giả định giống pretty_midi (1 beat = 3 nốt móc đơn)
- [CẦN VERIFY] quy ước của analyzer.
"""

from __future__ import annotations

import io
import tempfile
from bisect import bisect_right
from collections import defaultdict
from pathlib import Path
from typing import Callable

from app.song_schema import Song


class ExportError(ValueError):
    pass


def midi_safe_name(name: str, fallback: str = "track") -> str:
    """Tên track cho MIDI phải mã hoá được latin-1 (mido): bỏ dấu tiếng Việt, đ→d, bỏ ký tự ngoài ASCII.

    Đã gặp UnicodeEncodeError khi xuất bài có tên track "Giai điệu" (2026-09-13).
    """
    import unicodedata

    s = name.replace("đ", "d").replace("Đ", "D")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii").strip()
    return s or fallback


def song_to_midi_bytes(song: Song) -> bytes:
    import pretty_midi

    pm = pretty_midi.PrettyMIDI(initial_tempo=float(song.meta.bpm))
    num, den = song.meta.timeSignature
    pm.time_signature_changes.append(pretty_midi.TimeSignature(int(num), int(den), 0.0))
    for track in song.tracks:
        inst = pretty_midi.Instrument(program=0, name=midi_safe_name(track.name, track.id))
        for n in track.notes:
            inst.notes.append(
                pretty_midi.Note(
                    velocity=max(1, min(127, round(n.velocity * 127))),
                    pitch=int(n.midi),
                    start=float(n.start),
                    end=float(n.start + n.duration),
                )
            )
        pm.instruments.append(inst)
    buf = io.BytesIO()
    pm.write(buf)
    return buf.getvalue()


def _seconds_to_quarters(song: Song) -> Callable[[float], float]:
    num, den = song.meta.timeSignature
    compound = num % 3 == 0 and num > 3
    ql_per_beat = (4.0 / den) * (3 if compound else 1)
    beats = sorted(song.beats)
    if len(beats) < 2:
        qps = song.meta.bpm / 60.0
        return lambda t: t * qps

    def position(t: float) -> float:
        i = bisect_right(beats, t) - 1
        i = max(0, min(i, len(beats) - 2))
        span = beats[i + 1] - beats[i]
        if span <= 0:
            return float(i)
        return i + (t - beats[i]) / span

    origin = position(0.0)
    return lambda t: (position(t) - origin) * ql_per_beat


def _music_element(midis: list[int], quarter_length: float):
    """Nốt / hợp âm music21 KHÔNG mang dấu bình tường minh.

    music21 tạo cao độ từ số MIDI kèm `accidental = natural` cho phím trắng, và MusicXML ghi ra `<accidental>natural`
    trên gần như mọi nốt (thấy trên sheet 19.09.26). Bỏ đi để music21 tự đặt dấu hóa theo hóa biểu khi ghi file.
    """
    from music21 import chord, note

    uniq = sorted(set(midis))
    el = note.Note(uniq[0], quarterLength=quarter_length) if len(uniq) == 1 else chord.Chord(uniq, quarterLength=quarter_length)
    for p in el.pitches:
        if p.accidental is not None and p.accidental.name == "natural":
            p.accidental = None
    return el


def _key_signature(song: Song):
    """Hóa biểu từ `meta.key` dạng "C major" / "A minor" (analyzer ghi như vậy); không đọc được thì bỏ qua."""
    from music21 import key

    text = (song.meta.key or "").strip()
    if not text:
        return None
    parts = text.split()
    try:
        return key.Key(parts[0], parts[1].lower() if len(parts) > 1 else "major")
    except Exception:  # noqa: BLE001 - nhãn giọng lạ thì không vẽ hóa biểu, không làm hỏng cả bản nhạc
        return None


# Trường độ dễ đọc cho sheet học (nốt đen = 1): móc kép .. tròn, có chấm; và chùm ba (1/3, 2/3).
_READABLE_QL = (0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0)
_TRIPLET_QL = (1 / 3, 2 / 3)


def _readable_duration(q0: float, raw: float, room: float) -> float:
    """Trường độ chuẩn gần `raw` nhất mà không vượt `room` (khoảng tới nốt kế tiếp cùng tay)."""
    on_triplet = abs(q0 * 3 - round(q0 * 3)) < 1e-6 and abs(q0 * 4 - round(q0 * 4)) > 1e-6
    choices = [c for c in (_TRIPLET_QL if on_triplet else ()) + _READABLE_QL if c <= room + 1e-6] or [min(room, raw)]
    return min(choices, key=lambda c: (abs(c - raw), -c))


def _quantize(q: float) -> float:
    c4 = round(q * 4) / 4
    c3 = round(q * 3) / 3
    return c4 if abs(c4 - q) <= abs(c3 - q) else c3


def song_to_musicxml_bytes(song: Song) -> bytes:
    from music21 import metadata, meter, stream, tempo

    to_q = _seconds_to_quarters(song)
    num, den = song.meta.timeSignature
    score = stream.Score()
    score.metadata = metadata.Metadata()
    score.metadata.title = song.meta.title
    if song.meta.artist:
        score.metadata.composer = song.meta.artist

    parts_added = 0
    for track in song.tracks:
        if not track.notes:
            continue
        groups: dict[tuple[float, float], list[int]] = defaultdict(list)
        for n in track.notes:
            q0 = max(0.0, _quantize(to_q(n.start)))
            q1 = _quantize(to_q(n.start + n.duration))
            dur = q1 - q0
            if dur <= 0:
                dur = 0.25
            groups[(q0, dur)].append(int(n.midi))
        part = stream.Part()
        part.partName = track.name
        part.insert(0, meter.TimeSignature(f"{num}/{den}"))
        part.insert(0, tempo.MetronomeMark(number=round(float(song.meta.bpm), 2)))
        for (q0, dur), midis in sorted(groups.items()):
            part.insert(q0, _music_element(midis, dur))
        score.insert(0, part)
        parts_added += 1
    if parts_added == 0:
        raise ExportError("Bài không có nốt để xuất MusicXML")

    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "song.musicxml"
        written = score.write("musicxml", fp=str(out))
        return Path(written).read_bytes()


def song_to_piano_sheet_bytes(song: Song, difficulty: str) -> bytes:
    """Bản nhạc piano HAI KHUÔNG (khóa Sol tay phải, khóa Fa tay trái) từ đúng bản phối người học đang tập.

    Khách 19.09.26: "bài không có sheet thì app tạo sheet nhạc và hướng dẫn". Khác `song_to_musicxml_bytes` (xuất theo
    track gốc), hàm này lấy `arrangements.piano[difficulty]`; không có bản phối độ khó đó thì dùng mọi nốt của bài.
    Nốt không ghi tay: từ Đô giữa (MIDI 60) trở lên cho tay phải, thấp hơn cho tay trái.
    """
    from music21 import clef, metadata, meter, stream, tempo

    arrangement = song.arrangements.piano.get(difficulty)  # type: ignore[call-overload]
    notes = list(arrangement.notes) if arrangement and arrangement.notes else [n for t in song.tracks for n in t.notes]
    if not notes:
        raise ExportError("Bài không có nốt để tạo bản nhạc")

    to_q = _seconds_to_quarters(song)
    num, den = song.meta.timeSignature
    score = stream.Score()
    score.metadata = metadata.Metadata()
    score.metadata.title = song.meta.title
    if song.meta.artist:
        score.metadata.composer = song.meta.artist

    def hand_of(n) -> str:
        if n.hand in ("left", "right"):
            return n.hand
        return "right" if n.midi >= 60 else "left"

    parts_added = 0
    for hand, name, the_clef in (("right", "Tay phải", clef.TrebleClef()), ("left", "Tay trái", clef.BassClef())):
        # Gom theo thời điểm bắt đầu (hợp âm), trường độ = dài nhất trong nhóm
        by_onset: dict[float, tuple[list[int], float]] = {}
        for n in notes:
            if hand_of(n) != hand:
                continue
            q0 = max(0.0, _quantize(to_q(n.start)))
            raw = max(0.25, _quantize(to_q(n.start + n.duration)) - q0)
            midis, longest = by_onset.get(q0, ([], 0.0))
            midis.append(int(n.midi))
            by_onset[q0] = (midis, max(longest, raw))
        if not by_onset:
            continue
        part = stream.Part()
        part.partName = name
        part.insert(0, the_clef)
        ks = _key_signature(song)
        if ks is not None:
            part.insert(0, ks)
        part.insert(0, meter.TimeSignature(f"{num}/{den}"))
        if parts_added == 0:
            part.insert(0, tempo.MetronomeMark(number=round(float(song.meta.bpm), 2)))
        onsets = sorted(by_onset)
        for i, q0 in enumerate(onsets):
            midis, raw = by_onset[q0]
            room = (onsets[i + 1] - q0) if i + 1 < len(onsets) else raw
            part.insert(q0, _music_element(midis, _readable_duration(q0, raw, room)))
        score.insert(0, part)
        parts_added += 1

    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "sheet.musicxml"
        written = score.write("musicxml", fp=str(out))
        return Path(written).read_bytes()

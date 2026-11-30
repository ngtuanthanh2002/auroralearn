"""Đọc MIDI (pretty_midi 0.2.11.post0) và MusicXML/MXL (music21 10.5.0) thành danh sách nốt thô.

Không phụ thuộc analyzer: kết quả `ImportedScore` được `analyzer_bridge` chuyển thành `RawNote`
rồi gọi `build_song_from_notes`.

API đã verify (đọc source trong venv + chạy thử script trên máy dev):
- `pretty_midi.PrettyMIDI(file_obj)` nhận file pointer; `.instruments[i].name/.is_drum/.notes`;
  `Note.pitch/.start/.end/.velocity`; `.time_signature_changes[i].numerator/.denominator/.time`;
  `.get_tempo_changes()` -> (times, tempi); `.get_beats()`, `.get_downbeats()` theo tempo map +
  time signature thật (file 3/4 @90bpm cho downbeats cách 2.0 s); `.get_end_time()`.
- `music21.converter.parse(path)`; `Score.parts`; `Part.partName`; `Stream.stripTies()`, `.flatten()`,
  `.notes`; `Stream.metronomeMarkBoundaries()` -> [(startQL, endQL, MetronomeMark)] (mặc định 120 bpm
  khi file không có tempo); `MetronomeMark.secondsPerQuarter()`, `.getQuarterBPM()`;
  `TimeSignature.beatDuration/.barDuration.quarterLength`; `el.volume.velocityScalar` (None nếu file không ghi).
"""

from __future__ import annotations

import io
import re
import tempfile
from bisect import bisect_right
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

MIDI_EXTS = {".mid", ".midi"}
MUSICXML_EXTS = {".musicxml", ".xml", ".mxl"}

# Velocity mặc định khi MusicXML không ghi dynamics - giá trị khởi điểm, cần tinh chỉnh.
DEFAULT_VELOCITY = 0.8

_MELODY_TRACK_RE = re.compile(r"melod|\bright\b|\brh\b|treble|giai\s*đi[eệ]u|tay\s*ph[aả]i", re.IGNORECASE)


class ScoreImportError(ValueError):
    pass


@dataclass(frozen=True)
class ImportedNote:
    midi: int
    start: float
    duration: float
    velocity: float
    track: str


@dataclass
class ImportedScore:
    notes: list[ImportedNote]
    beats: list[float] = field(default_factory=list)
    downbeats: list[float] = field(default_factory=list)
    time_signature: Optional[tuple[int, int]] = None
    bpm: Optional[float] = None
    title: Optional[str] = None
    artist: Optional[str] = None
    track_names: list[str] = field(default_factory=list)


def choose_melody_track(track_names: list[str]) -> Optional[str]:
    """Track có tên gợi ý giai điệu/tay phải; không có -> None (để analyzer tự quyết)."""
    for name in track_names:
        if _MELODY_TRACK_RE.search(name):
            return name
    return None


class _UniqueNames:
    def __init__(self) -> None:
        self._seen: dict[str, int] = {}

    def make(self, name: str) -> str:
        count = self._seen.get(name, 0) + 1
        self._seen[name] = count
        return name if count == 1 else f"{name} ({count})"


def _r(x: float) -> float:
    return round(float(x), 6)


# ----------------------------------------------------------------------------- MIDI


def parse_midi(data: bytes) -> ImportedScore:
    import pretty_midi

    try:
        pm = pretty_midi.PrettyMIDI(io.BytesIO(data))
    except Exception as e:  # mido/pretty_midi ném nhiều loại lỗi khác nhau
        raise ScoreImportError(f"Không đọc được file MIDI: {e}") from e

    names = _UniqueNames()
    notes: list[ImportedNote] = []
    track_names: list[str] = []
    for idx, inst in enumerate(pm.instruments):
        # Bỏ track bộ gõ (kênh drum) và track không có nốt.
        if inst.is_drum or not inst.notes:
            continue
        name = names.make((inst.name or "").strip() or f"Track {idx + 1}")
        track_notes = [
            ImportedNote(
                midi=int(n.pitch),
                start=_r(n.start),
                duration=_r(n.end - n.start),
                velocity=max(0.0, min(1.0, n.velocity / 127.0)),
                track=name,
            )
            for n in inst.notes
            if n.end - n.start > 0
        ]
        if track_notes:
            track_names.append(name)
            notes.extend(track_notes)
    if not notes:
        raise ScoreImportError("File MIDI không có nốt nào (ngoài track bộ gõ)")

    ts_changes = sorted(pm.time_signature_changes, key=lambda t: t.time)
    if ts_changes and ts_changes[0].time <= 1e-6:
        time_signature = (int(ts_changes[0].numerator), int(ts_changes[0].denominator))
    else:
        # pretty_midi.get_downbeats() tự giả định 4/4 khi file không có meta time signature ở đầu,
        # nên truyền cùng giả định để beats/downbeats nhất quán.
        time_signature = (4, 4)

    notes.sort(key=lambda n: (n.start, n.midi))
    return ImportedScore(
        notes=notes,
        beats=[_r(b) for b in pm.get_beats()],
        downbeats=[_r(b) for b in pm.get_downbeats()],
        time_signature=time_signature,
        bpm=_dominant_midi_tempo(pm),
        track_names=track_names,
    )


def _dominant_midi_tempo(pm) -> Optional[float]:
    """Tempo (quarter/phút) chiếm thời lượng dài nhất trong tempo map."""
    times, tempi = pm.get_tempo_changes()
    if len(tempi) == 0:
        return None
    end = max(float(pm.get_end_time()), float(times[-1]))
    best_i, best_len = 0, -1.0
    for i in range(len(tempi)):
        seg_end = float(times[i + 1]) if i + 1 < len(times) else end
        length = seg_end - float(times[i])
        if length > best_len:
            best_i, best_len = i, length
    return round(float(tempi[best_i]), 2)


# ----------------------------------------------------------------------------- MusicXML


class _TempoMap:
    """Đổi vị trí quarterLength -> giây dựa trên metronomeMarkBoundaries của cả score."""

    def __init__(self, boundaries) -> None:
        segs: list[tuple[float, float, float]] = []
        for start, end, mm in boundaries:
            try:
                spq = float(mm.secondsPerQuarter())
            except Exception:
                spq = 0.5  # 120 bpm - cùng mặc định music21 dùng khi không có tempo
            segs.append((float(start), float(end), spq))
        segs.sort()
        self.segs = segs or [(0.0, 0.0, 0.5)]

    def seconds(self, q: float) -> float:
        total = 0.0
        for s, e, spq in self.segs:
            if q <= s:
                break
            total += (min(q, e) - s) * spq
        last_s, last_e, last_spq = self.segs[-1]
        if q > last_e:
            total += (q - max(last_e, last_s)) * last_spq
        return total

    def dominant_bpm(self) -> Optional[float]:
        best = max(self.segs, key=lambda seg: seg[1] - seg[0])
        return round(60.0 / best[2], 2) if best[2] > 0 else None


def parse_musicxml(data: bytes, ext: str) -> ImportedScore:
    from music21 import chord, converter, meter, note, stream

    ext = ext.lower()
    if ext not in MUSICXML_EXTS:
        raise ScoreImportError(f"Phần mở rộng không hỗ trợ: {ext}")
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / f"score{ext}"
        path.write_bytes(data)
        try:
            parsed = converter.parse(str(path))
        except Exception as e:
            raise ScoreImportError(f"Không đọc được file MusicXML: {e}") from e

    if isinstance(parsed, stream.Part):
        score = stream.Score()
        score.insert(0, parsed)
    elif isinstance(parsed, stream.Score):
        score = parsed
    else:
        raise ScoreImportError("File MusicXML không chứa bản nhạc (Score) hợp lệ")

    tempo_map = _TempoMap(score.flatten().metronomeMarkBoundaries())
    names = _UniqueNames()
    notes: list[ImportedNote] = []
    track_names: list[str] = []
    for idx, part in enumerate(score.parts):
        name = names.make((part.partName or "").strip() or f"Part {idx + 1}")
        flat = part.stripTies().flatten()
        part_notes: list[ImportedNote] = []
        for el in flat.notes:
            ql = float(el.duration.quarterLength)
            if ql <= 0:  # nốt hoa mỹ (grace) không có trường độ
                continue
            if isinstance(el, note.Note):
                pitches = [int(el.pitch.midi)]
            elif isinstance(el, chord.Chord):
                pitches = [int(p.midi) for p in el.pitches]
            else:  # Unpitched (bộ gõ) ...
                continue
            q0 = float(el.offset)
            start = tempo_map.seconds(q0)
            duration = tempo_map.seconds(q0 + ql) - start
            if duration <= 0:
                continue
            vel = el.volume.velocityScalar
            velocity = float(vel) if vel is not None else DEFAULT_VELOCITY
            for midi in pitches:
                part_notes.append(
                    ImportedNote(midi=midi, start=_r(start), duration=_r(duration),
                                 velocity=max(0.0, min(1.0, velocity)), track=name)
                )
        if part_notes:
            track_names.append(name)
            notes.extend(part_notes)
    if not notes:
        raise ScoreImportError("File MusicXML không có nốt nào có cao độ")

    beats_q, downbeats_q, time_signature = _measure_grid(score, meter, stream)
    title = artist = None
    md = score.metadata
    if md is not None:
        title = md.title or None
        artist = md.composer or None

    notes.sort(key=lambda n: (n.start, n.midi))
    return ImportedScore(
        notes=notes,
        beats=[_r(tempo_map.seconds(q)) for q in beats_q],
        downbeats=[_r(tempo_map.seconds(q)) for q in downbeats_q],
        time_signature=time_signature,
        bpm=tempo_map.dominant_bpm(),
        title=title,
        artist=artist,
        track_names=track_names,
    )


def _measure_grid(score, meter, stream) -> tuple[list[float], list[float], Optional[tuple[int, int]]]:
    """Beats/downbeats (đơn vị quarterLength) từ các ô nhịp của part đầu tiên.

    Ô nhịp đầu ngắn hơn độ dài ô theo nhịp -> coi là ô lấy đà (anacrusis): beat căn từ cuối ô,
    không có downbeat.
    """
    parts = list(score.parts)
    if not parts:
        return [], [], None
    measures = list(parts[0].getElementsByClass(stream.Measure))
    if not measures:
        return [], [], None
    current_ts = None
    first_ts: Optional[tuple[int, int]] = None
    beats: list[float] = []
    downbeats: list[float] = []
    eps = 1e-6
    for i, m in enumerate(measures):
        if m.timeSignature is not None:
            current_ts = m.timeSignature
        ts = current_ts or meter.TimeSignature("4/4")
        if first_ts is None:
            first_ts = (int(ts.numerator), int(ts.denominator))
        m_off = float(m.offset)
        m_len = float(m.duration.quarterLength)
        bar_ql = float(ts.barDuration.quarterLength)
        beat_ql = float(ts.beatDuration.quarterLength)
        if m_len <= eps or beat_ql <= eps:
            continue
        if i == 0 and m_len < bar_ql - eps:
            t = m_off + m_len - beat_ql
            pickup = []
            while t >= m_off - eps:
                pickup.append(max(t, m_off))
                t -= beat_ql
            beats.extend(sorted(pickup))
            continue
        downbeats.append(m_off)
        k = 0
        while m_off + k * beat_ql < m_off + m_len - eps:
            beats.append(m_off + k * beat_ql)
            k += 1
    return beats, downbeats, first_ts


def parse_score_file(data: bytes, filename: str) -> ImportedScore:
    ext = Path(filename).suffix.lower()
    if ext in MIDI_EXTS:
        return parse_midi(data)
    if ext in MUSICXML_EXTS:
        return parse_musicxml(data, ext)
    raise ScoreImportError("Chỉ hỗ trợ .mid, .midi, .musicxml, .xml, .mxl")


def beat_length_at(beats: list[float], t: float, fallback: float) -> float:
    """Độ dài phách tại thời điểm t theo lưới beat (dùng cho thống kê nhịp)."""
    if len(beats) < 2:
        return fallback
    i = bisect_right(beats, t) - 1
    i = max(0, min(i, len(beats) - 2))
    length = beats[i + 1] - beats[i]
    return length if length > 0 else fallback

"""Sinh bản phối piano theo cấp độ + sự kiện hợp âm guitar (luật, không cần model) - docs/01 mục B7.

| Cấp    | Tay phải                                   | Tay trái                                  |
|--------|--------------------------------------------|-------------------------------------------|
| easy   | Melody, bỏ nốt trang trí, nhịp ≤ móc đơn   | Nốt gốc hợp âm, mỗi ô nhịp 1 lần          |
| normal | Melody đầy đủ                              | Hợp âm khối 3 nốt theo phách (voice leading) |
| hard   | Melody + nốt hòa âm bên dưới nốt dài       | Rải hợp âm kiểu Alberti (gốc-5-3-5) theo móc đơn |

Guitar: mỗi hợp âm (≠ "N") → GuitarChordEvent(label, shape=None - frontend tự tra chords-db, strum).
Mọi ngưỡng là GIÁ TRỊ KHỞI ĐIỂM, CẦN TINH CHỈNH.
"""

from __future__ import annotations

from bisect import bisect_right
from dataclasses import dataclass, replace
from typing import Literal, Sequence

import numpy as np

from ..schema import ChordEvent, GuitarChordEvent
from .chords import NO_CHORD, ChordSymbol, parse_chord_label
from .fingering import suggest_fingering
from .melody import skyline_melody
from .notes import RawNote
from .quantize import dedupe_notes, grid_beats_per_bar, quantize_notes, time_to_beat

Difficulty = Literal["easy", "normal", "hard"]
Hand = Literal["left", "right"]

RIGHT_HAND_RANGE = (60, 84)  # C4–C6 (docs/01 B4)
LEFT_ROOT_LOW = 48  # C3: nốt gốc tay trái nằm trong [48, 59]
LEFT_CHORD_RANGE = (48, 64)  # hợp âm khối tay trái nằm trong C3–E4
ORNAMENT_BEATS = 0.25  # easy: bỏ nốt ngắn hơn 1/4 phách (móc kép) - giá trị khởi điểm
HARMONY_MIN_BEATS = 1.0  # hard: chỉ thêm nốt hòa âm cho nốt dài ≥ 1 phách - giá trị khởi điểm

# Mẫu quạt cho một ô nhịp: "D" xuống, "U" lên, "-" nghỉ. Các ký tự chia ĐỀU độ dài ô nhịp
# (4/4: 8 ký tự = 8 móc đơn: "xuống - xuống lên - lên xuống lên" - điệu phổ biến trong docs/01 B7).
STRUM_PATTERNS: dict[tuple[int, int], str] = {
    (4, 4): "D-DU-UDU",
    (3, 4): "D-DUDU",
    (2, 4): "D-DU",
    (6, 8): "D-UD-U",
}


@dataclass
class ArrangedNote:
    midi: int
    start: float
    duration: float
    velocity: float
    hand: Hand
    finger: int | None = None


def strum_pattern(time_signature: tuple[int, int]) -> str:
    return STRUM_PATTERNS.get(tuple(time_signature), "D" * max(1, int(time_signature[0])))  # type: ignore[arg-type]


def guitar_events(chords: Sequence[ChordEvent], time_signature: tuple[int, int]) -> list[GuitarChordEvent]:
    pattern = strum_pattern(time_signature)
    return [
        GuitarChordEvent(start=c.start, end=c.end, label=c.label, shape=None, strum=pattern)
        for c in chords
        if c.label != NO_CHORD and c.end > c.start
    ]


def fit_to_range(notes: Sequence[RawNote], low: int = RIGHT_HAND_RANGE[0], high: int = RIGHT_HAND_RANGE[1]) -> list[RawNote]:
    """Dời cả giai điệu theo quãng tám để trung vị gần giữa tầm, rồi gập từng nốt ngoài tầm vào trong."""
    if not notes:
        return []
    if high - low < 12:
        raise ValueError("Tầm phải rộng ít nhất 1 quãng tám")
    med = float(np.median([n.midi for n in notes]))
    shift = 12 * int(round(((low + high) / 2 - med) / 12))
    out: list[RawNote] = []
    for n in notes:
        m = n.midi + shift
        while m < low:
            m += 12
        while m > high:
            m -= 12
        out.append(replace(n, midi=m))
    return out


def _symbol_at(chords: Sequence[ChordEvent], t: float) -> ChordSymbol | None:
    for c in chords:
        if c.start - 1e-6 <= t < c.end - 1e-6:
            try:
                return parse_chord_label(c.label)
            except ValueError:
                return None
    return None


class _ChordLookup:
    """Tra hợp âm tại thời điểm t, cho kết quả Y HỆT `_symbol_at` nhưng không quét cả danh sách cho mỗi nốt.

    `_symbol_at` là O(số hợp âm) mỗi lần gọi, bản phối gọi nó cho từng nốt / từng phách nên cả bài thành O(n^2)
    (đo 2026-09-21: 10.000 nốt mất 3,5 giây chỉ riêng hàm này). Khi hợp âm đã sắp theo thời gian và không chồng nhau
    (trường hợp của analyzer), tìm nhị phân; nếu không (người dùng sửa tay tạo ra chồng lấn) thì quét như cũ để giữ
    đúng quy tắc "hợp âm đầu tiên trong danh sách chứa t".
    """

    def __init__(self, chords: Sequence[ChordEvent]) -> None:
        self.chords = list(chords)
        self.lo = [c.start - 1e-6 for c in self.chords]
        self.fast = all(
            self.chords[i].start <= self.chords[i + 1].start and self.chords[i].end <= self.chords[i + 1].start
            for i in range(len(self.chords) - 1)
        )
        self._parsed: dict[int, ChordSymbol | None] = {}

    def _parse(self, i: int) -> ChordSymbol | None:
        if i not in self._parsed:
            try:
                self._parsed[i] = parse_chord_label(self.chords[i].label)
            except ValueError:
                self._parsed[i] = None
        return self._parsed[i]

    def at(self, t: float) -> ChordSymbol | None:
        if not self.fast:
            for i, c in enumerate(self.chords):
                if c.start - 1e-6 <= t < c.end - 1e-6:
                    return self._parse(i)
            return None
        i = bisect_right(self.lo, t) - 1
        if i >= 0 and t < self.chords[i].end - 1e-6:
            return self._parse(i)
        return None


def _bars(beats: Sequence[float], downbeats: Sequence[float], beats_per_bar: int, end_time: float) -> list[tuple[float, float]]:
    b = sorted(beats)
    d = sorted(downbeats) if downbeats else b[:: max(1, beats_per_bar)]
    bars: list[tuple[float, float]] = []
    for i, s in enumerate(d):
        if i + 1 < len(d):
            e = d[i + 1]
        else:
            ibi = b[-1] - b[-2] if len(b) >= 2 else 0.5
            e = max(s + beats_per_bar * ibi, end_time) if s < end_time else s + beats_per_bar * ibi
            e = min(e, max(end_time, s + ibi))
        if e > s + 1e-6 and s < end_time:
            bars.append((s, e))
    return bars


def _beat_spans(beats: Sequence[float], end_time: float) -> list[tuple[float, float]]:
    b = sorted(beats)
    spans = [(s, e) for s, e in zip(b[:-1], b[1:]) if s < end_time - 1e-6]
    return spans


def _triad_voicings(sym: ChordSymbol, low: int, high: int) -> list[list[int]]:
    pcs = sym.pitch_classes[:3]
    out: list[list[int]] = []
    for k in range(3):
        order = pcs[k:] + pcs[:k]
        first = low + ((order[0] - low) % 12)
        voicing = [first]
        for pc in order[1:]:
            nxt = voicing[-1] + ((pc - voicing[-1]) % 12 or 12)
            voicing.append(nxt)
        if voicing[-1] <= high:
            out.append(voicing)
    return out or [[low + ((pcs[0] - low) % 12) + i for i in (0, 4 if sym.quality in ("maj", "7", "maj7") else 3, 7)]]


def _closest_voicing(options: list[list[int]], prev: list[int] | None) -> list[int]:
    if prev is None:
        return min(options, key=lambda v: v[0])  # thế thấp nhất (thường là thế gốc)
    return min(options, key=lambda v: sum(abs(a - b) for a, b in zip(v, prev)))


def _right_hand(melody: Sequence[RawNote], beats: Sequence[float], difficulty: Difficulty, chords: Sequence[ChordEvent]) -> list[RawNote]:
    notes = fit_to_range(melody)
    # Mảng numpy dựng MỘT lần: `time_to_beat` nhận list thì chép lại cả danh sách beat ở mỗi lần gọi (O(n^2) cả bài).
    beat_arr = np.asarray(beats, dtype=float)
    lookup = _ChordLookup(chords)
    if difficulty == "easy":
        kept = [n for n in notes if time_to_beat(n.start + n.duration, beat_arr) - time_to_beat(n.start, beat_arr) >= ORNAMENT_BEATS - 1e-6]
        notes = dedupe_notes(quantize_notes(kept, beats, subdivisions=2))
        notes = skyline_melody(notes, onset_tolerance=1e-3)
        return notes
    if difficulty == "hard":
        extra: list[RawNote] = []
        for n in notes:
            dur_beats = time_to_beat(n.start + n.duration, beat_arr) - time_to_beat(n.start, beat_arr)
            sym = lookup.at(n.start + 1e-4)
            if sym is None or dur_beats < HARMONY_MIN_BEATS - 1e-6:
                continue
            cands = [m for m in range(n.midi - 9, n.midi - 2) if m % 12 in sym.pitch_classes]
            if cands:
                extra.append(replace(n, midi=max(cands), velocity=round(n.velocity * 0.8, 4)))
        notes = dedupe_notes(list(notes) + extra)
    return list(notes)


def _left_hand(
    chords: Sequence[ChordEvent],
    beats: Sequence[float],
    downbeats: Sequence[float],
    beats_per_bar: int,
    end_time: float,
    difficulty: Difficulty,
) -> list[RawNote]:
    out: list[RawNote] = []
    lookup = _ChordLookup(chords)
    if difficulty == "easy":
        for s, e in _bars(beats, downbeats, beats_per_bar, end_time):
            sym = lookup.at(s + 1e-4) or lookup.at((s + e) / 2)
            if sym is None:
                continue
            out.append(RawNote(midi=LEFT_ROOT_LOW + sym.root_pc, start=s, duration=e - s, velocity=0.6))
        return out

    prev: list[int] | None = None
    prev_sym: ChordSymbol | None = None
    half_counter = 0
    for s, e in _beat_spans(beats, end_time):
        sym = lookup.at(s + 1e-4)
        if sym is None:
            prev_sym = None
            continue
        voicing = _closest_voicing(_triad_voicings(sym, *LEFT_CHORD_RANGE), prev)
        prev = voicing
        if difficulty == "normal":
            for m in voicing:
                out.append(RawNote(midi=m, start=s, duration=e - s, velocity=0.55))
        else:  # hard: Alberti (gốc – 5 – 3 – 5) theo móc đơn, dùng thế gốc để rải rõ nốt gốc
            if sym != prev_sym:
                half_counter = 0
            root = LEFT_ROOT_LOW + sym.root_pc
            third = root + ((sym.pitch_classes[1] - sym.root_pc) % 12)
            fifth = root + ((sym.pitch_classes[2] - sym.root_pc) % 12)
            pattern = (root, fifth, third, fifth)
            half = (e - s) / 2
            for k in range(2):
                out.append(RawNote(midi=pattern[half_counter % 4], start=s + k * half, duration=half, velocity=0.5))
                half_counter += 1
        prev_sym = sym
    return out


def arrange_piano(
    melody: Sequence[RawNote],
    chords: Sequence[ChordEvent],
    beats: Sequence[float],
    downbeats: Sequence[float],
    time_signature: tuple[int, int],
    difficulty: Difficulty,
    *,
    end_time: float | None = None,
) -> list[ArrangedNote]:
    """Bản phối 2 tay cho một cấp độ, đã gán tay và gợi ý ngón."""
    if len(beats) < 2:
        raise ValueError("Cần ít nhất 2 beat")
    if end_time is None:
        end_time = max([n.start + n.duration for n in melody] + [c.end for c in chords] + [0.0])
    rh = _right_hand(melody, beats, difficulty, chords)
    lh = _left_hand(chords, beats, downbeats, grid_beats_per_bar(time_signature), end_time, difficulty)
    result: list[ArrangedNote] = []
    for hand, notes in (("right", rh), ("left", lh)):
        fingers = suggest_fingering(notes, hand)  # type: ignore[arg-type]
        for n, f in zip(notes, fingers):
            if n.duration <= 0:
                continue
            result.append(
                ArrangedNote(midi=int(n.midi), start=float(n.start), duration=float(n.duration),
                             velocity=float(np.clip(n.velocity, 0, 1)), hand=hand, finger=f)  # type: ignore[arg-type]
            )
    result.sort(key=lambda a: (a.start, a.midi))
    return result

"""Các tối ưu hiệu năng (2026-09-21) phải cho kết quả Y HỆT cách làm cũ."""

from __future__ import annotations

import random
import time

from pianoai_analyzer.schema import ChordEvent
from pianoai_analyzer.theory.arrange import _ChordLookup, _symbol_at
from pianoai_analyzer.theory.notes import RawNote
from pianoai_analyzer.theory.pipeline import build_song_from_notes

LABELS = ["C", "Am", "F", "G7", "Dm", "E", "Bb", "khong-phai-hop-am"]


def _chords(rng: random.Random, overlap: bool) -> list[ChordEvent]:
    out, t = [], 0.0
    for _ in range(40):
        d = rng.choice([0.5, 1.0, 2.0])
        start = t - (rng.random() if overlap and rng.random() < 0.3 else 0.0)
        out.append(ChordEvent(start=max(0.0, start), end=t + d, label=rng.choice(LABELS), midi=[]))
        t += d + (rng.choice([0.0, 0.0, 0.25]))
    if overlap:
        rng.shuffle(out)
    return out


def test_tra_hop_am_giong_het_cach_cu():
    rng = random.Random(0)
    for overlap in (False, True):
        for _ in range(20):
            chords = _chords(rng, overlap)
            lookup = _ChordLookup(chords)
            end = max(c.end for c in chords) + 1
            for t in [rng.uniform(-1, end) for _ in range(300)] + [c.start + 1e-4 for c in chords] + [c.end for c in chords]:
                assert lookup.at(t) == _symbol_at(chords, t), (overlap, t)


def test_phoi_bai_dai_khong_con_tang_theo_binh_phuong():
    """Trước khi sửa: 5.000 nốt 4,0 giây, 10.000 nốt 18,2 giây (gấp 4,5 lần khi gấp đôi số nốt)."""

    def run(n: int) -> float:
        span = n * 0.12
        raw = [RawNote(midi=48 + (i * 7) % 36, start=i * span / n, duration=0.2, velocity=0.8, track="t") for i in range(n)]
        t0 = time.perf_counter()
        build_song_from_notes(raw, song_id="x", title="x", source="midi", beats=[0.0, 0.5])
        return time.perf_counter() - t0

    small, big = run(1500), run(3000)
    assert big / small < 3.0, (small, big)

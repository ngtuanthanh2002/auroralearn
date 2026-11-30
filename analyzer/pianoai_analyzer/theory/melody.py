"""Trích giai điệu thuần (không AI): skyline cho bản chép đa âm, phân đoạn nốt từ đường f0.

Dùng ở pipeline audio (sau torchcrepe / basic-pitch) và ở pipeline MIDI một track.
"""

from __future__ import annotations

import math
from dataclasses import replace
from typing import Sequence

import numpy as np

from .notes import RawNote


def skyline_indices(notes: Sequence[RawNote], *, onset_tolerance: float = 0.05) -> list[int]:
    """Chỉ số các nốt thuộc "skyline": tại mỗi cụm onset (chênh ≤ onset_tolerance giây) lấy nốt cao nhất.

    Thêm ràng buộc: bỏ nốt nằm hoàn toàn bên dưới một nốt melody đang còn vang và cao hơn
    (tránh nốt đệm chen vào giữa nốt dài của giai điệu). `onset_tolerance` là giá trị khởi điểm.
    """
    order = sorted(range(len(notes)), key=lambda i: (notes[i].start, -notes[i].midi))
    chosen: list[int] = []
    i = 0
    while i < len(order):
        j = i
        t0 = notes[order[i]].start
        while j + 1 < len(order) and notes[order[j + 1]].start - t0 <= onset_tolerance:
            j += 1
        top = max(order[i : j + 1], key=lambda k: notes[k].midi)
        if chosen:
            prev = notes[chosen[-1]]
            still_sounding = prev.start + prev.duration > notes[top].start + 1e-6
            if still_sounding and prev.midi > notes[top].midi:
                i = j + 1
                continue
        chosen.append(top)
        i = j + 1
    return chosen


def drop_low_outliers(notes: Sequence[RawNote], *, window: int = 4, max_below: int = 12) -> list[RawNote]:
    """Bỏ nốt thấp hơn trung vị cao độ của các nốt lân cận (tối đa `window` nốt mỗi bên) quá `max_below` nửa cung.

    Skyline trên bản chép đa âm lấy cả nốt bass khi giai điệu nghỉ (chạy thật trên Kaggle 2026-09-14: D2, A2, F1
    lẫn vào giai điệu Gymnopédie No.3). `window`, `max_below` là giá trị khởi điểm, cần tinh chỉnh.
    """
    ordered = sorted(notes, key=lambda n: (n.start, -n.midi))
    if len(ordered) < 3:
        return list(ordered)
    pitches = np.asarray([n.midi for n in ordered], dtype=float)
    keep: list[RawNote] = []
    for i, n in enumerate(ordered):
        neighbours = np.concatenate([pitches[max(0, i - window) : i], pitches[i + 1 : i + 1 + window]])
        if neighbours.size and n.midi < float(np.median(neighbours)) - max_below:
            continue
        keep.append(n)
    return keep


def make_monophonic(notes: Sequence[RawNote]) -> list[RawNote]:
    """Cắt đuôi nốt trước tại onset nốt sau để không chồng nhau."""
    ordered = sorted(notes, key=lambda n: (n.start, -n.midi))
    out: list[RawNote] = []
    for k, n in enumerate(ordered):
        if k + 1 < len(ordered):
            nxt = ordered[k + 1].start
            if n.start + n.duration > nxt and nxt > n.start:
                n = replace(n, duration=nxt - n.start)
        if n.duration > 0:
            out.append(n)
    return out


def skyline_melody(notes: Sequence[RawNote], *, onset_tolerance: float = 0.05) -> list[RawNote]:
    idx = skyline_indices(notes, onset_tolerance=onset_tolerance)
    return make_monophonic([notes[i] for i in idx])


def hz_to_midi_float(f0_hz: np.ndarray) -> np.ndarray:
    f = np.asarray(f0_hz, dtype=float)
    out = np.full(f.shape, np.nan)
    ok = np.isfinite(f) & (f > 0)
    out[ok] = 69.0 + 12.0 * np.log2(f[ok] / 440.0)
    return out


def _nan_median_filter(x: np.ndarray, win: int) -> np.ndarray:
    if win <= 1:
        return x.copy()
    half = win // 2
    out = np.full(x.shape, np.nan)
    for i in range(x.size):
        if not np.isfinite(x[i]):
            continue
        w = x[max(0, i - half) : i + half + 1]
        w = w[np.isfinite(w)]
        out[i] = float(np.median(w))
    return out


def segment_f0_to_notes(
    f0_hz: np.ndarray,
    hop_sec: float,
    *,
    confidence: np.ndarray | None = None,
    confidence_threshold: float = 0.5,
    median_win: int = 5,
    min_note_sec: float = 0.08,
    max_gap_sec: float = 0.03,
    track: str | None = "melody",
) -> list[RawNote]:
    """Phân đoạn đường f0 (Hz, NaN/0 = không có tiếng) thành nốt MIDI.

    1. Hz → MIDI thực; khung có confidence < ngưỡng → unvoiced.
    2. Lọc trung vị (bỏ qua NaN) để giảm rung/vibrato và lỗi quãng tám thoáng qua.
    3. Làm tròn nửa cung, gom khung liên tiếp cùng cao độ thành đoạn.
    4. Bắc cầu khoảng lặng ngắn (≤ max_gap_sec) giữa hai đoạn cùng cao độ; bỏ đoạn < min_note_sec.
    Velocity = trung bình confidence của đoạn (nếu có), ngược lại 0.8.
    Mọi ngưỡng là giá trị khởi điểm, cần tinh chỉnh.
    """
    midi = hz_to_midi_float(f0_hz)
    if confidence is not None:
        conf = np.asarray(confidence, dtype=float)
        midi[~(conf >= confidence_threshold)] = np.nan
    else:
        conf = None
    midi = _nan_median_filter(midi, median_win)
    rounded = np.where(np.isfinite(midi), np.round(midi), -1).astype(int)

    runs: list[list[int]] = []  # [pitch, start_frame, end_frame_exclusive]
    for i, p in enumerate(rounded):
        if p < 0:
            continue
        if runs and runs[-1][0] == p and runs[-1][2] == i:
            runs[-1][2] = i + 1
        else:
            runs.append([int(p), i, i + 1])

    max_gap = int(math.floor(max_gap_sec / hop_sec + 1e-9))
    merged: list[list[int]] = []
    for r in runs:
        if merged and merged[-1][0] == r[0] and r[1] - merged[-1][2] <= max_gap:
            merged[-1][2] = r[2]
        else:
            merged.append(list(r))

    min_frames = max(1, int(math.ceil(min_note_sec / hop_sec - 1e-9)))
    notes: list[RawNote] = []
    for p, s, e in merged:
        if e - s < min_frames or not (0 <= p <= 127):
            continue
        vel = float(np.clip(np.nanmean(conf[s:e]), 0.0, 1.0)) if conf is not None else 0.8
        notes.append(RawNote(midi=p, start=s * hop_sec, duration=(e - s) * hop_sec, velocity=vel, track=track))
    return notes

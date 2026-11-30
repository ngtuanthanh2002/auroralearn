"""Lưới beat & lượng tử hóa onset/duration theo lưới beat THỰC (hỗ trợ tempo thay đổi).

Ý tưởng: giữa hai beat liên tiếp chia đều `subdivisions` phần (2 = móc đơn/1/8, 4 = móc kép/1/16
khi phách là nốt đen). Vì chia theo từng khoảng beat riêng, tempo thay đổi (rubato, accelerando)
được tôn trọng - không ép một BPM cố định.
"""

from __future__ import annotations

import math
from dataclasses import replace
from typing import Sequence

import numpy as np

from .notes import RawNote


def grid_beats_per_bar(time_signature: tuple[int, int] | Sequence[int]) -> int:
    """Số phách của LƯỚI BEAT trong một ô nhịp.

    Nhịp ghép (tử số chia hết cho 3 và lớn hơn 3: 6/8, 9/8, 12/8, 6/4) tính mỗi phách là một nốt chấm dôi, nên 6/8 có
    2 phách. Đây là quy ước của pretty_midi (`get_beats`: "every third 8th note" cho 6/8) và music21 (`beatDuration`),
    nơi lấy beat khi nhập MIDI/MusicXML, và cũng là công thức của máy chủ (`exporter._seconds_to_quarters`) và web
    (`lib/sheet/sheetTime.ts`). Trước 2026-09-21 pipeline dùng thẳng tử số nên các nơi lệch nhau gấp 3.
    """
    num = int(time_signature[0])
    return num // 3 if num % 3 == 0 and num > 3 else max(1, num)


def beats_from_bpm(bpm: float, duration: float, offset: float = 0.0) -> list[float]:
    """Sinh lưới beat đều từ BPM, phủ tới ít nhất `duration` giây (thêm 1 beat cuối)."""
    if bpm <= 0:
        raise ValueError("bpm phải > 0")
    period = 60.0 / bpm
    offset = max(0.0, float(offset))
    span = max(0.0, duration - offset)
    n = int(math.ceil(span / period - 1e-9)) + 1
    n = max(n, 2)
    return [offset + i * period for i in range(n)]


def median_bpm(beats: Sequence[float]) -> float | None:
    """BPM đại diện = 60 / trung vị khoảng cách beat."""
    if len(beats) < 2:
        return None
    ibi = np.diff(np.asarray(sorted(beats), dtype=float))
    ibi = ibi[ibi > 1e-6]
    if ibi.size == 0:
        return None
    return 60.0 / float(np.median(ibi))


def extend_beats(beats: Sequence[float], until: float, *, from_time: float = 0.0) -> list[float]:
    """Ngoại suy lưới beat (dùng khoảng beat ở biên) để phủ đoạn [from_time, until].

    Không sinh beat âm. Beat gốc được giữ nguyên.
    """
    b = sorted({float(x) for x in beats})
    if len(b) < 2:
        raise ValueError("Cần ít nhất 2 beat để ngoại suy")
    head = b[1] - b[0]
    tail = b[-1] - b[-2]
    if head <= 0 or tail <= 0:
        raise ValueError("Khoảng beat không hợp lệ")
    front: list[float] = []
    t = b[0] - head
    while t >= max(0.0, from_time) - 1e-9 and t >= -1e-9:
        front.append(max(0.0, t))
        t -= head
    front.reverse()
    back: list[float] = []
    t = b[-1]
    while t < until - 1e-9:
        t += tail
        back.append(t)
    return front + b + back


def subdivision_grid(beats: Sequence[float], subdivisions: int) -> np.ndarray:
    """Lưới thời gian: mỗi khoảng beat chia đều `subdivisions` phần."""
    if subdivisions < 1:
        raise ValueError("subdivisions phải >= 1")
    b = np.asarray(sorted(beats), dtype=float)
    if b.size < 2:
        return b
    steps = np.arange(subdivisions, dtype=float) / subdivisions
    starts = b[:-1, None] + (np.diff(b)[:, None] * steps[None, :])
    return np.concatenate([starts.reshape(-1), b[-1:]])


def snap_index(t: float, grid: np.ndarray) -> int:
    """Chỉ số điểm lưới gần `t` nhất (lưới đã sắp xếp tăng)."""
    idx = int(np.searchsorted(grid, t))
    if idx <= 0:
        return 0
    if idx >= grid.size:
        return grid.size - 1
    return idx if (grid[idx] - t) < (t - grid[idx - 1]) else idx - 1


def time_to_beat(t: float, beats: Sequence[float]) -> float:
    """Đổi giây → vị trí beat (số thực, beat đầu = 0), ngoại suy tuyến tính ở hai biên."""
    b = np.asarray(beats, dtype=float)
    if b.size < 2:
        raise ValueError("Cần ít nhất 2 beat")
    if t < b[0]:
        return float((t - b[0]) / (b[1] - b[0]))
    if t > b[-1]:
        return float(b.size - 1 + (t - b[-1]) / (b[-1] - b[-2]))
    return float(np.interp(t, b, np.arange(b.size, dtype=float)))


def beat_to_time(x: float, beats: Sequence[float]) -> float:
    """Ngược của `time_to_beat`."""
    b = np.asarray(beats, dtype=float)
    if b.size < 2:
        raise ValueError("Cần ít nhất 2 beat")
    n = b.size
    if x < 0:
        return float(b[0] + x * (b[1] - b[0]))
    if x > n - 1:
        return float(b[-1] + (x - (n - 1)) * (b[-1] - b[-2]))
    return float(np.interp(x, np.arange(n, dtype=float), b))


def quantize_notes(
    notes: Sequence[RawNote], beats: Sequence[float], subdivisions: int = 4, *, min_steps: int = 1
) -> list[RawNote]:
    """Snap onset và điểm kết thúc của từng nốt vào lưới chia nhỏ của beat.

    - Onset → điểm lưới gần nhất; kết thúc → điểm lưới gần nhất.
    - Nếu độ dài sau snap < `min_steps` ô lưới → kéo dài thành `min_steps` ô.
    - Nốt vượt quá cuối lưới được ngoại suy theo bước lưới cuối.
    """
    grid = subdivision_grid(beats, subdivisions)
    if grid.size < 2:
        raise ValueError("Cần ít nhất 2 beat để lượng tử hóa")
    last_step = float(grid[-1] - grid[-2])
    out: list[RawNote] = []
    for n in notes:
        si = snap_index(n.start, grid)
        ei = snap_index(n.start + n.duration, grid)
        if n.start + n.duration > grid[-1]:
            # ngoại suy phần vượt cuối lưới
            ei = grid.size - 1 + int(round((n.start + n.duration - grid[-1]) / last_step))
        if ei - si < min_steps:
            ei = si + min_steps
        start = float(grid[si])
        end = float(grid[ei]) if ei < grid.size else float(grid[-1] + (ei - (grid.size - 1)) * last_step)
        out.append(replace(n, start=start, duration=end - start))
    return out


def dedupe_notes(notes: Sequence[RawNote]) -> list[RawNote]:
    """Gộp các nốt trùng (cùng track, cùng cao độ, cùng onset) - giữ nốt dài nhất, velocity lớn nhất.

    Sau lượng tử hóa hay xuất hiện nốt trùng do onset gần nhau bị snap chung một điểm.
    """
    best: dict[tuple[str | None, int, float], RawNote] = {}
    for n in notes:
        key = (n.track, n.midi, round(n.start, 6))
        cur = best.get(key)
        if cur is None:
            best[key] = n
        else:
            best[key] = replace(
                cur, duration=max(cur.duration, n.duration), velocity=max(cur.velocity, n.velocity)
            )
    return sorted(best.values(), key=lambda x: (x.start, x.midi))


def estimate_tempo_from_onsets(
    onsets: Sequence[float],
    *,
    min_bpm: float = 60.0,
    max_bpm: float = 180.0,
    prior_center_bpm: float = 110.0,
) -> tuple[float, float, float]:
    """Ước lượng (bpm, phase_giây, độ_tin_cậy 0..1) từ inter-onset interval (IOI).

    ĐỘ TIN CẬY THẤP - chỉ dùng khi không có beat tracker và không có BPM.
    Thuật toán:
      1. Lấy IOI giữa mọi cặp onset cách nhau ≤ 2 giây (không chỉ liền kề).
      2. Với mỗi BPM ứng viên, chấm điểm IOI nào gần bội số nguyên của chu kỳ beat
         (Gaussian theo độ lệch pha, trọng số 1/bội số) × prior log-Gaussian quanh `prior_center_bpm`
         để giảm nhầm gấp đôi/nửa tempo.
      3. Chọn phase làm nhiều onset rơi gần lưới nhất.
    Các hằng số (2 giây, sigma 0.05, prior 110 BPM, độ rộng prior 1 octave) là giá trị khởi điểm,
    cần tinh chỉnh.
    """
    t = np.unique(np.round(np.asarray(onsets, dtype=float), 3))
    if t.size < 3:
        return 120.0, float(t[0] % 0.5) if t.size else 0.0, 0.0
    iois: list[float] = []
    for i in range(t.size):
        j = i + 1
        while j < t.size and t[j] - t[i] <= 2.0:
            iois.append(float(t[j] - t[i]))
            j += 1
    ioi = np.asarray(iois)
    ioi = ioi[ioi > 0.08]
    if ioi.size == 0:
        return 120.0, 0.0, 0.0
    candidates = np.arange(min_bpm, max_bpm + 1e-9, 0.5)
    scores = np.zeros(candidates.size)
    explained = np.zeros(candidates.size)
    for k, bpm in enumerate(candidates):
        period = 60.0 / bpm
        r = ioi / period
        m = np.round(r)
        valid = m >= 1
        dev = np.abs(r - m)
        w = np.exp(-(dev**2) / (2 * 0.05**2)) * valid / np.maximum(m, 1)
        prior = math.exp(-0.5 * (math.log2(bpm / prior_center_bpm)) ** 2)
        scores[k] = w.sum() * prior
        explained[k] = float(np.mean((dev < 0.1) & valid))
    best = int(np.argmax(scores))
    bpm = float(candidates[best])
    period = 60.0 / bpm
    phases = np.linspace(0.0, period, 40, endpoint=False)
    phase_scores = []
    for ph in phases:
        d = ((t - ph) / period) % 1.0
        d = np.minimum(d, 1.0 - d)
        phase_scores.append(float(np.sum(d < 0.08)))
    coarse = float(phases[int(np.argmax(phase_scores))])
    # tinh chỉnh pha: trung bình độ lệch có dấu của các onset gần lưới
    d = ((t - coarse) / period + 0.5) % 1.0 - 0.5
    near = np.abs(d) < 0.08
    phase = float((coarse + (float(np.mean(d[near])) * period if near.any() else 0.0)) % period)
    confidence = float(np.clip(explained[best], 0.0, 1.0))
    return bpm, phase, confidence

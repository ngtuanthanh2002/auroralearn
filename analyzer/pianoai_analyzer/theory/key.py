"""Ước lượng giọng (key) bằng thuật toán Krumhansl–Schmuckler (tương quan Pearson chroma với 24 hồ sơ giọng).

Hồ sơ đang dùng: "simple weights" của Craig Sapp.
  - Nguồn: https://extras.humdrum.org/man/keycor/ (mô tả: ổn định nhất với đoạn nhạc dài, nhiễu hơn với đoạn ngắn).
  - Giá trị số dưới đây lấy từ music21 10.5.0 (`music21/analysis/discrete.py`, lớp SimpleWeights.getWeights),
    in ra bằng `getWeights('major'|'minor')`, không chép tay.

Vì sao đổi từ Krumhansl–Kessler (đo 2026-09-15, `tools/analyzer-eval/key_eval.py`, MIDI MAESTRO v3.0.0 có giọng trong
tên bài; chọn cấu hình trên split train, báo trên test/validation, `mir_eval.key.weighted_score`):
  - Cũ KK + trọng số độ dài × velocity: test đúng 77.3% (weighted 0.839, n=110), validation 72.0% (0.783, n=75).
  - Mới simple weights + đếm số nốt:    test đúng 85.5% (weighted 0.886),        validation 88.0% (0.913).
  Hạn chế: đo trên nốt MIDI chuẩn; nốt do analyzer chép từ audio có thể có nốt giả, chưa đo trên audio.
Chỉ số 0 = chủ âm, tăng dần theo nửa cung.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Sequence

import numpy as np

from .notes import RawNote, pc_name

MAJOR_PROFILE: tuple[float, ...] = (2, 0, 1, 0, 1, 1, 0, 2, 0, 1, 0, 1)
MINOR_PROFILE: tuple[float, ...] = (2, 0, 1, 1, 0, 1, 0, 2, 1, 0, 0.5, 0.5)

Mode = Literal["major", "minor"]


@dataclass(frozen=True)
class KeyEstimate:
    tonic_pc: int
    mode: Mode
    correlation: float

    @property
    def label(self) -> str:
        """Nhãn dạng giống ký hiệu hợp âm: "C" (C trưởng), "Am" (La thứ)."""
        return pc_name(self.tonic_pc) + ("m" if self.mode == "minor" else "")


def pitch_class_histogram(notes: Sequence[RawNote]) -> np.ndarray:
    """Chroma 12 chiều = số nốt mỗi cao độ (đo tốt hơn trọng số độ dài × velocity, xem docstring module)."""
    chroma = np.zeros(12, dtype=float)
    for n in notes:
        chroma[n.midi % 12] += 1.0
    return chroma


def rank_keys(chroma: Sequence[float]) -> list[KeyEstimate]:
    """Tương quan Pearson giữa chroma và 24 hồ sơ giọng (xoay vòng), sắp xếp giảm dần."""
    c = np.asarray(chroma, dtype=float)
    if c.shape != (12,):
        raise ValueError("chroma phải có 12 phần tử")
    if c.sum() <= 0 or np.std(c) == 0:
        return []
    out: list[KeyEstimate] = []
    for mode, profile in (("major", MAJOR_PROFILE), ("minor", MINOR_PROFILE)):
        p = np.asarray(profile, dtype=float)
        for tonic in range(12):
            r = float(np.corrcoef(np.roll(p, tonic), c)[0, 1])
            out.append(KeyEstimate(tonic_pc=tonic, mode=mode, correlation=r))  # type: ignore[arg-type]
    out.sort(key=lambda k: k.correlation, reverse=True)
    return out


def estimate_key(chroma: Sequence[float]) -> KeyEstimate | None:
    """Giọng có tương quan cao nhất; None nếu chroma rỗng/phẳng."""
    ranked = rank_keys(chroma)
    return ranked[0] if ranked else None


def estimate_key_from_notes(notes: Sequence[RawNote]) -> KeyEstimate | None:
    return estimate_key(pitch_class_histogram(notes))

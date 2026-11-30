"""Kiểu dữ liệu nốt thô dùng chung trong pipeline + tiện ích tên nốt."""

from __future__ import annotations

from dataclasses import dataclass

# Cách viết tên pitch class cố định (trộn thăng/giáng theo thói quen ghi hợp âm phổ biến).
# Không phụ thuộc giọng - frontend có thể tự đổi cách viết (enharmonic) nếu cần.
PITCH_CLASS_NAMES: tuple[str, ...] = ("C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")

_NAME_TO_PC: dict[str, int] = {
    "C": 0, "B#": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "Fb": 4, "E#": 5, "F": 5,
    "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11, "Cb": 11,
}

BLACK_KEY_PCS: frozenset[int] = frozenset({1, 3, 6, 8, 10})


@dataclass
class RawNote:
    """Nốt thô (chưa có id). Thời gian tính bằng giây; velocity trong 0..1."""

    midi: int
    start: float
    duration: float
    velocity: float  # 0..1
    track: str | None = None

    @property
    def end(self) -> float:
        return self.start + self.duration


def pc_name(pc: int) -> str:
    return PITCH_CLASS_NAMES[pc % 12]


def name_to_pc(name: str) -> int:
    """'C#' → 1, 'Bb' → 10. Ném ValueError nếu tên không hợp lệ."""
    if name not in _NAME_TO_PC:
        raise ValueError(f"Tên nốt không hợp lệ: {name!r}")
    return _NAME_TO_PC[name]

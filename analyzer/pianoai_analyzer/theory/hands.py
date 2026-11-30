"""Phân tay trái/phải cho nốt piano (heuristic, có giải thích).

Chiến lược:
  A. Nếu dữ liệu có ≥ 2 track (ví dụ MIDI piano tách RH/LH, hoặc melody/accompaniment từ audio):
     - Track melody (nếu chỉ định) → tay phải; các track còn lại → tay trái.
     - Không chỉ định: track có cao độ trung bình cao nhất → phải, thấp nhất → trái,
       track ở giữa → theo cao độ trung bình so với ngưỡng C4 (60).
     Lý do: người soạn MIDI piano thường đã tách tay theo track - tin dữ liệu gốc hơn đoán.
  B. Một track: duyệt theo cụm onset (các nốt bấm cùng lúc), với mỗi cụm chọn điểm cắt
     "nốt thấp → trái, nốt cao → phải" có chi phí nhỏ nhất:
       chi phí = khoảng cách tới "tâm" hiện tại của mỗi tay
               + phạt nếu tầm một tay vượt `max_span` nửa cung (ràng buộc tầm tay)
               + phạt nếu một tay phải bấm > 5 nốt.
     Tâm mỗi tay cập nhật trơn (exponential smoothing) để bám theo vị trí tay di chuyển.
Mọi hằng số là GIÁ TRỊ KHỞI ĐIỂM, CẦN TINH CHỈNH (và nên cho người dùng sửa trong editor).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Sequence

import numpy as np

from .notes import RawNote

Hand = Literal["left", "right"]


@dataclass
class HandConfig:
    right_center: float = 67.0  # G4 - tâm khởi đầu tay phải
    left_center: float = 48.0  # C3 - tâm khởi đầu tay trái
    max_span: int = 14  # tầm tay thoải mái ~ quãng 9 (giá trị khởi điểm)
    span_penalty: float = 12.0  # phạt cho mỗi nửa cung vượt tầm
    count_penalty: float = 24.0  # phạt cho mỗi nốt vượt 5 ngón
    onset_tolerance: float = 0.03  # nốt cách nhau ≤ 30 ms coi là bấm cùng lúc
    smoothing: float = 0.35  # hệ số cập nhật tâm tay
    min_center_gap: float = 7.0  # giữ hai tâm cách nhau tối thiểu
    track_split_midi: float = 60.0  # C4 - ngưỡng cho track ở giữa (chiến lược A)


def _clusters(notes: Sequence[RawNote], tol: float) -> list[list[int]]:
    order = sorted(range(len(notes)), key=lambda i: (notes[i].start, notes[i].midi))
    groups: list[list[int]] = []
    for i in order:
        if groups and notes[i].start - notes[groups[-1][0]].start <= tol:
            groups[-1].append(i)
        else:
            groups.append([i])
    return groups


def _split_cost(pitches: list[int], k: int, rc: float, lc: float, cfg: HandConfig) -> float:
    left, right = pitches[:k], pitches[k:]
    cost = sum(abs(p - lc) for p in left) + sum(abs(p - rc) for p in right)
    for group in (left, right):
        if group:
            cost += cfg.span_penalty * max(0, (max(group) - min(group)) - cfg.max_span)
            cost += cfg.count_penalty * max(0, len(group) - 5)
    return cost


def assign_hands_by_pitch(notes: Sequence[RawNote], config: HandConfig | None = None) -> list[Hand]:
    cfg = config or HandConfig()
    hands: list[Hand] = ["right"] * len(notes)
    rc, lc = cfg.right_center, cfg.left_center
    for group in _clusters(notes, cfg.onset_tolerance):
        group.sort(key=lambda i: notes[i].midi)
        pitches = [notes[i].midi for i in group]
        costs = [_split_cost(pitches, k, rc, lc, cfg) for k in range(len(pitches) + 1)]
        k = int(np.argmin(costs))
        for idx_pos, i in enumerate(group):
            hands[i] = "left" if idx_pos < k else "right"
        if k > 0:
            lc = (1 - cfg.smoothing) * lc + cfg.smoothing * float(np.mean(pitches[:k]))
        if k < len(pitches):
            rc = (1 - cfg.smoothing) * rc + cfg.smoothing * float(np.mean(pitches[k:]))
        if rc - lc < cfg.min_center_gap:
            mid = (rc + lc) / 2
            rc, lc = mid + cfg.min_center_gap / 2, mid - cfg.min_center_gap / 2
    return hands


def assign_hands(
    notes: Sequence[RawNote], config: HandConfig | None = None, *, melody_track: str | None = None
) -> list[Hand]:
    """Trả về danh sách tay cùng thứ tự với `notes`."""
    cfg = config or HandConfig()
    tracks = sorted({n.track for n in notes if n.track is not None})
    if len(tracks) >= 2 and all(n.track is not None for n in notes):
        if melody_track in tracks:
            return ["right" if n.track == melody_track else "left" for n in notes]
        means = {t: float(np.mean([n.midi for n in notes if n.track == t])) for t in tracks}
        highest = max(tracks, key=lambda t: means[t])
        lowest = min(tracks, key=lambda t: means[t])
        track_hand: dict[str, Hand] = {}
        for t in tracks:
            if t == highest:
                track_hand[t] = "right"
            elif t == lowest:
                track_hand[t] = "left"
            else:
                track_hand[t] = "right" if means[t] >= cfg.track_split_midi else "left"
        return [track_hand[n.track] for n in notes]  # type: ignore[index]
    return assign_hands_by_pitch(notes, cfg)

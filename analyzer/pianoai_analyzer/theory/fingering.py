"""Gợi ý ngón bấm piano bằng quy hoạch động (Viterbi) - MÔ HÌNH ĐƠN GIẢN.

Đây KHÔNG phải tái hiện một mô hình đã công bố (ví dụ Parncutt et al. 1997); là mô hình chi phí
tự đặt, dễ giải thích, đủ dùng để gợi ý cho người mới:

  - Ngón 1 (cái) → 5 (út). Với tay phải, "hướng tự nhiên" là cao độ tăng khi số ngón tăng;
    tay trái ngược lại (đối xứng gương).
  - Chi phí giữa hai nốt liên tiếp (p1, f1) → (p2, f2):
      * cùng ngón, khác phím → phạt `same_finger_move_penalty` (+ theo khoảng cách);
      * đúng hướng tự nhiên → |khoảng cách − 2 nửa cung × chênh ngón| vượt dung sai;
      * ngược hướng (vắt/luồn ngón) → chỉ cho phép khi có ngón cái, phạt `thumb_cross_penalty`,
        cấm (chi phí rất lớn) nếu không có ngón cái.
  - Chi phí nút: ngón cái / ngón út trên phím đen bị phạt nhẹ.
  - Hợp âm (các nốt cùng onset): ngón gán đơn điệu theo cao độ; chi phí giữa hai cụm là trung bình
    chi phí các cặp nốt. Nghỉ dài (> `reset_gap_sec`) → giảm chi phí chuyển (tay được đặt lại vị trí).
Mọi hằng số là GIÁ TRỊ KHỞI ĐIỂM, CẦN TINH CHỈNH (lý tưởng là có giáo viên piano góp ý).
"""

from __future__ import annotations

from dataclasses import dataclass
from itertools import combinations
from typing import Literal, Sequence

from .notes import BLACK_KEY_PCS, RawNote

Hand = Literal["left", "right"]
FINGERS: tuple[int, ...] = (1, 2, 3, 4, 5)


@dataclass
class FingeringConfig:
    semitones_per_finger: float = 2.0
    tolerance: float = 1.0
    stretch_weight: float = 1.0
    same_finger_move_penalty: float = 4.0
    thumb_cross_penalty: float = 2.0
    max_cross_semitones: int = 5  # vắt/luồn ngón xa hơn thì phạt thêm theo khoảng vượt
    impossible_cost: float = 50.0
    thumb_black_penalty: float = 1.0
    pinky_black_penalty: float = 0.5
    onset_tolerance: float = 0.03
    reset_gap_sec: float = 1.0
    reset_factor: float = 0.2


def pair_cost(p1: int, f1: int, p2: int, f2: int, hand: Hand, cfg: FingeringConfig) -> float:
    """Chi phí đặt ngón f2 lên phím p2 ngay sau ngón f1 trên phím p1."""
    d = (p2 - p1) if hand == "right" else (p1 - p2)  # >0: hướng từ ngón cái về ngón út
    df = f2 - f1
    if df == 0:
        return 0.0 if p1 == p2 else cfg.same_finger_move_penalty + 0.5 * abs(d)
    if d != 0 and (df > 0) != (d > 0):
        if 1 not in (f1, f2):
            return cfg.impossible_cost
        return cfg.thumb_cross_penalty + cfg.stretch_weight * max(0, abs(d) - cfg.max_cross_semitones)
    expected = cfg.semitones_per_finger * abs(df)
    return cfg.stretch_weight * max(0.0, abs(abs(d) - expected) - cfg.tolerance)


def _node_cost(pitches: Sequence[int], fingers: Sequence[int], hand: Hand, cfg: FingeringConfig) -> float:
    cost = 0.0
    for p, f in zip(pitches, fingers):
        if p % 12 in BLACK_KEY_PCS:
            if f == 1:
                cost += cfg.thumb_black_penalty
            elif f == 5:
                cost += cfg.pinky_black_penalty
    for k in range(len(pitches) - 1):
        cost += pair_cost(pitches[k], fingers[k], pitches[k + 1], fingers[k + 1], hand, cfg)
    return cost


def _candidates(n: int, hand: Hand) -> list[tuple[int, ...]]:
    """Gán ngón cho n nốt đã sắp tăng cao độ: tay phải ngón tăng, tay trái ngón giảm."""
    combos = list(combinations(FINGERS, n))
    return combos if hand == "right" else [tuple(reversed(c)) for c in combos]


def suggest_fingering(
    notes: Sequence[RawNote], hand: Hand, config: FingeringConfig | None = None
) -> list[int | None]:
    """Trả về ngón (1..5) cho từng nốt theo thứ tự đầu vào; None nếu cụm > 5 nốt (nốt thừa)."""
    cfg = config or FingeringConfig()
    if not notes:
        return []
    order = sorted(range(len(notes)), key=lambda i: (notes[i].start, notes[i].midi))
    clusters: list[list[int]] = []
    for i in order:
        if clusters and notes[i].start - notes[clusters[-1][0]].start <= cfg.onset_tolerance:
            clusters[-1].append(i)
        else:
            clusters.append([i])

    playable: list[list[int]] = []
    for c in clusters:
        c.sort(key=lambda i: notes[i].midi)
        if len(c) > 5:  # giữ 5 nốt ngoài cùng phía giai điệu (phải: cao nhất, trái: thấp nhất)
            c = c[-5:] if hand == "right" else c[:5]
        playable.append(c)

    states: list[list[tuple[int, ...]]] = [_candidates(len(c), hand) for c in playable]
    pitches = [[notes[i].midi for i in c] for c in playable]

    cost = [_node_cost(pitches[0], s, hand, cfg) for s in states[0]]
    back: list[list[int]] = [[0] * len(states[0])]
    for t in range(1, len(playable)):
        prev_end = max(notes[i].start + notes[i].duration for i in playable[t - 1])
        gap = notes[playable[t][0]].start - prev_end
        factor = cfg.reset_factor if gap > cfg.reset_gap_sec else 1.0
        new_cost: list[float] = []
        new_back: list[int] = []
        for s in states[t]:
            node = _node_cost(pitches[t], s, hand, cfg)
            best_val, best_j = float("inf"), 0
            for j, ps in enumerate(states[t - 1]):
                trans = sum(
                    pair_cost(pa, fa, pb, fb, hand, cfg)
                    for pa, fa in zip(pitches[t - 1], ps)
                    for pb, fb in zip(pitches[t], s)
                ) / (len(ps) * len(s))
                val = cost[j] + factor * trans
                if val < best_val:
                    best_val, best_j = val, j
            new_cost.append(best_val + node)
            new_back.append(best_j)
        cost = new_cost
        back.append(new_back)  # `back = back + [...]` chép lại cả danh sách mỗi bước -> O(n^2) theo số cụm nốt

    result: list[int | None] = [None] * len(notes)
    j = min(range(len(cost)), key=lambda k: cost[k])
    for t in range(len(playable) - 1, -1, -1):
        for i, f in zip(playable[t], states[t][j]):
            result[i] = f
        j = back[t][j]
    return result

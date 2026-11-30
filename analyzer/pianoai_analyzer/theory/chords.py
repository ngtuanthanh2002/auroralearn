"""Suy hợp âm từ nốt đã chép (phương án 2 trong docs/01 mục B5).

Các bước:
  1. Chia bài thành đoạn theo phách (mặc định), nửa ô nhịp hoặc ô nhịp.
  2. Mỗi đoạn: chroma 12 chiều có trọng số = thời lượng chồng lấn × velocity.
  3. Template matching (cosine) với từ vựng: maj, min, 7, maj7, m7 trên 12 chủ âm + "N" (không hợp âm).
     Cộng điểm nhỏ khi CHỦ ÂM có mặt trong đoạn và khi chủ âm trùng nốt trầm - để phá thế hoà khi
     chroma nghèo nốt (ví dụ đoạn chỉ có nốt F khớp ngang nhau với C#, F, Dm, Bb; không có luật này
     argmax sẽ chọn mẫu đứng đầu danh sách là C#).
  4. Làm mượt bằng HMM + Viterbi: xác suất tự chuyển cao để tránh đổi hợp âm liên tục.
  5. Gộp đoạn liền kề cùng nhãn. Nốt thấp nhất trong đoạn → bass (slash chord tùy chọn).

Mọi tham số trong `ChordConfig` là GIÁ TRỊ KHỞI ĐIỂM, CẦN TINH CHỈNH bằng bộ test có ground-truth
(xem pianoai_analyzer/eval).
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field
from typing import Literal, Sequence

import numpy as np

from .notes import RawNote, name_to_pc, pc_name

NO_CHORD = "N"

# Quãng (nửa cung) tính từ chủ âm.
QUALITIES: dict[str, tuple[int, ...]] = {
    "maj": (0, 4, 7),
    "min": (0, 3, 7),
    "7": (0, 4, 7, 10),
    "maj7": (0, 4, 7, 11),
    "m7": (0, 3, 7, 10),
}
QUALITY_ORDER: tuple[str, ...] = ("maj", "min", "7", "maj7", "m7")
_SUFFIX: dict[str, str] = {"maj": "", "min": "m", "7": "7", "maj7": "maj7", "m7": "m7"}
_SUFFIX_TO_QUALITY: dict[str, str] = {"": "maj", "m": "min", "7": "7", "maj7": "maj7", "m7": "m7"}
_LABEL_RE = re.compile(r"^([A-G][#b]?)(maj7|m7|7|m)?(?:/([A-G][#b]?))?$")


@dataclass(frozen=True)
class ChordSymbol:
    root_pc: int
    quality: str
    bass_pc: int | None = None

    def label(self, *, slash: bool = True) -> str:
        base = pc_name(self.root_pc) + _SUFFIX[self.quality]
        if slash and self.bass_pc is not None and self.bass_pc != self.root_pc:
            return f"{base}/{pc_name(self.bass_pc)}"
        return base

    @property
    def pitch_classes(self) -> list[int]:
        return [(self.root_pc + i) % 12 for i in QUALITIES[self.quality]]


def parse_chord_label(label: str) -> ChordSymbol | None:
    """"C" / "Am" / "G7" / "Cmaj7" / "Dm7" / "C/E" → ChordSymbol; "N" → None.

    Ném ValueError nếu nhãn nằm ngoài từ vựng hỗ trợ.
    """
    if label == NO_CHORD:
        return None
    m = _LABEL_RE.match(label.strip())
    if not m:
        raise ValueError(f"Nhãn hợp âm không hỗ trợ: {label!r}")
    root = name_to_pc(m.group(1))
    quality = _SUFFIX_TO_QUALITY[m.group(2) or ""]
    bass = name_to_pc(m.group(3)) if m.group(3) else None
    return ChordSymbol(root, quality, bass)


def voice_chord(symbol: ChordSymbol, *, low: int = 48, triad_only: bool = False) -> list[int]:
    """Thế bấm thế gốc: chủ âm trong [low, low+11]; slash chord thêm nốt bass bên dưới."""
    intervals = QUALITIES[symbol.quality][:3] if triad_only else QUALITIES[symbol.quality]
    root_midi = low + ((symbol.root_pc - low) % 12)
    notes = [root_midi + i for i in intervals]
    if symbol.bass_pc is not None and symbol.bass_pc != symbol.root_pc:
        bass = root_midi - ((symbol.root_pc - symbol.bass_pc) % 12)
        notes = [bass] + notes
    return sorted(notes)


@dataclass
class ChordConfig:
    """Tham số khởi điểm - cần tinh chỉnh."""

    segment: Literal["beat", "half_bar", "bar"] = "beat"
    self_transition: float = 0.7  # xác suất giữ nguyên hợp âm giữa 2 đoạn liên tiếp
    temperature: float = 20.0  # độ "sắc" khi đổi điểm cosine → log-xác suất
    seventh_penalty: float = 0.05  # trừ điểm hợp âm 7 để ưu tiên hợp âm 3 nốt khi mơ hồ
    root_weight: float = 0.08  # cộng × (năng lượng chủ âm / năng lượng lớn nhất của đoạn)
    bass_root_bonus: float = 0.04  # cộng khi nốt trầm nhất của đoạn là chủ âm
    no_chord_score: float = 0.2  # điểm cố định của trạng thái "N"
    silence_ratio: float = 0.05  # đoạn có năng lượng < 5% đoạn mạnh nhất → coi như im lặng
    slash: bool = False  # thêm "/bass" vào nhãn khi bass khác chủ âm
    states: tuple[str, ...] = field(default_factory=lambda: QUALITY_ORDER)


@dataclass
class ChordSegment:
    start: float
    end: float
    symbol: ChordSymbol | None  # None = "N"
    label: str


def _templates(qualities: Sequence[str]) -> tuple[np.ndarray, list[ChordSymbol]]:
    rows: list[np.ndarray] = []
    symbols: list[ChordSymbol] = []
    for q in qualities:
        for root in range(12):
            v = np.zeros(12)
            for i in QUALITIES[q]:
                v[(root + i) % 12] = 1.0
            rows.append(v / np.linalg.norm(v))
            symbols.append(ChordSymbol(root, q))
    return np.vstack(rows), symbols


def segment_bounds(
    beats: Sequence[float],
    *,
    end_time: float,
    mode: str = "beat",
    beats_per_bar: int = 4,
    downbeats: Sequence[float] | None = None,
) -> list[tuple[float, float]]:
    """Ranh giới đoạn phân tích hợp âm, bám theo lưới beat."""
    b = sorted(float(x) for x in beats)
    if end_time > b[-1] + 1e-6:
        b.append(end_time)
    if mode == "beat":
        idx = list(range(len(b)))
    else:
        step = beats_per_bar if mode == "bar" else max(1, beats_per_bar // 2)
        # pha của ô nhịp lấy theo downbeat đầu tiên nếu có
        phase = 0
        if downbeats:
            d0 = min(downbeats)
            phase = int(np.argmin([abs(x - d0) for x in b])) % step
        idx = sorted({0, *range(phase, len(b), step), len(b) - 1})
    bounds = [(b[i], b[j]) for i, j in zip(idx[:-1], idx[1:]) if b[j] - b[i] > 1e-6]
    return bounds


def segment_chroma(
    notes: Sequence[RawNote], bounds: Sequence[tuple[float, float]]
) -> tuple[np.ndarray, list[int | None]]:
    """Chroma (S×12) theo trọng số chồng lấn × velocity, và pitch class bass (nốt thấp nhất) mỗi đoạn."""
    chroma = np.zeros((len(bounds), 12))
    bass: list[int | None] = [None] * len(bounds)
    if not notes or not bounds:
        return chroma, bass
    starts = np.array([n.start for n in notes])
    ends = np.array([n.start + n.duration for n in notes])
    midis = np.array([n.midi for n in notes])
    vels = np.array([max(n.velocity, 0.05) for n in notes])
    for s, (s0, s1) in enumerate(bounds):
        overlap = np.minimum(ends, s1) - np.maximum(starts, s0)
        mask = overlap > 1e-6
        if not mask.any():
            continue
        np.add.at(chroma[s], midis[mask] % 12, overlap[mask] * vels[mask])
        bass[s] = int(midis[mask].min() % 12)
    return chroma, bass


def viterbi(log_emission: np.ndarray, self_transition: float) -> np.ndarray:
    """Viterbi với ma trận chuyển "tự chuyển p, còn lại chia đều" (không cần dựng K×K)."""
    S, K = log_emission.shape
    if S == 0:
        return np.zeros(0, dtype=int)
    log_stay = np.log(self_transition)
    log_move = np.log((1.0 - self_transition) / max(K - 1, 1))
    delta = log_emission[0] - np.log(K)
    back = np.zeros((S, K), dtype=int)
    for t in range(1, S):
        best_prev = int(np.argmax(delta))
        stay = delta + log_stay
        move = delta[best_prev] + log_move
        use_move = move > stay
        back[t] = np.where(use_move, best_prev, np.arange(K))
        delta = np.where(use_move, move, stay) + log_emission[t]
    path = np.zeros(S, dtype=int)
    path[-1] = int(np.argmax(delta))
    for t in range(S - 1, 0, -1):
        path[t - 1] = back[t, path[t]]
    return path


def root_bonus(
    chroma: np.ndarray, bass: Sequence[int | None], symbols: Sequence[ChordSymbol], cfg: ChordConfig
) -> np.ndarray:
    """Điểm cộng S×(K) ưu tiên mẫu có chủ âm đang vang (và là nốt trầm) - phá thế hoà khi chroma nghèo nốt."""
    S = chroma.shape[0]
    roots = np.array([s.root_pc for s in symbols])
    peak = chroma.max(axis=1, keepdims=True)
    rel = np.divide(chroma, peak, out=np.zeros_like(chroma), where=peak > 0)  # S×12, 0..1
    bonus = cfg.root_weight * rel[:, roots]  # S×K
    bass_arr = np.array([-1 if b is None else b for b in bass])
    bonus += cfg.bass_root_bonus * (bass_arr[:, None] == roots[None, :])
    return bonus if S else np.zeros((0, len(symbols)))


def recognize_chords(
    notes: Sequence[RawNote],
    beats: Sequence[float],
    *,
    end_time: float | None = None,
    beats_per_bar: int = 4,
    downbeats: Sequence[float] | None = None,
    config: ChordConfig | None = None,
) -> list[ChordSegment]:
    """Nhận dạng chuỗi hợp âm. Trả về các đoạn đã gộp (nhãn liền kề giống nhau được nối)."""
    cfg = config or ChordConfig()
    if len(beats) < 2:
        raise ValueError("Cần ít nhất 2 beat")
    if end_time is None:
        end_time = max([n.start + n.duration for n in notes], default=float(max(beats)))
    bounds = segment_bounds(
        beats, end_time=end_time, mode=cfg.segment, beats_per_bar=beats_per_bar, downbeats=downbeats
    )
    chroma, bass = segment_chroma(notes, bounds)
    templates, symbols = _templates(cfg.states)
    energy = chroma.sum(axis=1)
    max_energy = float(energy.max()) if energy.size else 0.0
    norms = np.linalg.norm(chroma, axis=1, keepdims=True)
    cos = (chroma / np.maximum(norms, 1e-12)) @ templates.T  # S × (K-1)
    penalty = np.array([cfg.seventh_penalty if len(QUALITIES[s.quality]) == 4 else 0.0 for s in symbols])
    scores = cos - penalty[None, :] + root_bonus(chroma, bass, symbols, cfg)
    silent = energy <= cfg.silence_ratio * max_energy if max_energy > 0 else np.ones(len(bounds), bool)
    n_col = np.full((len(bounds), 1), cfg.no_chord_score)
    scores = np.hstack([scores, n_col])
    scores[silent, :-1] = 0.0
    scores[silent, -1] = 1.0
    logits = cfg.temperature * scores
    log_em = logits - np.logaddexp.reduce(logits, axis=1, keepdims=True)
    path = viterbi(log_em, cfg.self_transition)

    segments: list[ChordSegment] = []
    bass_votes: list[Counter[int]] = []
    for s, state in enumerate(path):
        sym = symbols[state] if state < len(symbols) else None
        (s0, s1) = bounds[s]
        if segments and segments[-1].symbol == sym:
            segments[-1].end = s1
        else:
            segments.append(ChordSegment(start=s0, end=s1, symbol=sym, label=""))
            bass_votes.append(Counter())
        if bass[s] is not None:
            bass_votes[-1][bass[s]] += 1  # type: ignore[index]
    for seg, votes in zip(segments, bass_votes):
        if seg.symbol is None:
            seg.label = NO_CHORD
            continue
        if votes:
            b_pc = votes.most_common(1)[0][0]
            if b_pc in seg.symbol.pitch_classes:
                seg.symbol = ChordSymbol(seg.symbol.root_pc, seg.symbol.quality, b_pc)
        seg.label = seg.symbol.label(slash=cfg.slash)
    return segments


def chord_at(segments: Sequence[ChordSegment], t: float) -> ChordSegment | None:
    for seg in segments:
        if seg.start - 1e-6 <= t < seg.end - 1e-6:
            return seg
    return None

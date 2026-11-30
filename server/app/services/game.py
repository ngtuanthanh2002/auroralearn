"""Mini game mũi tên: một bài duy nhất (Happy Birthday), một cấp độ, mỗi tài khoản 1 lượt (khách đổi từ 2 lượt ngày 2026-11-09).

Hai việc, cả hai TẤT ĐỊNH:

1. `CHART` + `SOUND`: bài được viết sẵn trong code. Giai điệu lặp `ROUNDS` lần. Vòng đầu nhịp đều `START_BPM` đúng
   `EASY_SEC` giây ("15 giây đầu dễ"), các vòng sau nhịp tăng liên tục tới `END_BPM` ("xong nhanh dần").
   Nốt láy ngắn (trường độ dưới `MIN_ARROW_BEATS` phách) vẫn kêu nhưng không có mũi tên. Mỗi cao độ luôn ứng với một
   làn (`LANE_OF_MIDI`), chọn để hai mũi tên liên tiếp không bao giờ cùng làn.
2. `score_taps`: ghép từng lần bấm với mũi tên cùng làn gần nhất chưa trúng trong cửa sổ GOOD; không ghép được là bấm
   thừa (mất combo và trừ điểm để chặn kiểu bấm liên tục cả 4 làn). Mũi tên không ai bấm là trượt. Web
   (`web/src/lib/game/chart.ts`) có bản sao để hiện điểm tức thì; máy chủ chấm lại vì khách có trao thưởng.

Mọi ngưỡng và nhịp ở đây là GIÁ TRỊ KHỞI ĐIỂM, chưa thử với người chơi thật.

Bản quyền: giai điệu Happy Birthday to You (chị em Hill, 1893) đã thuộc phạm vi công cộng theo phán quyết tòa liên bang
Los Angeles tháng 6/2016 (vụ Good Morning to You Productions v. Warner/Chappell). Phần đệm ở đây tự viết.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Sequence

GAME_SONG_ID = "game-happy-birthday"
GAME_TITLE = "Happy Birthday"
# Cột `difficulty` của bảng điểm vẫn còn (bảng dùng chung với dữ liệu cũ); game nay chỉ có một cấp độ.
GAME_LEVEL = "normal"
MAX_ATTEMPTS = 1

LANES = 4
PERFECT_SEC = 0.06
GOOD_SEC = 0.14
PERFECT_POINTS = 100
GOOD_POINTS = 60
EXTRA_TAP_PENALTY = 20
# Hệ số combo: 1 + min(combo, 50) * 0.02 -> tối đa x2 từ combo 50 trở đi (combo tính TRƯỚC lần bấm hiện tại).
COMBO_CAP = 50
COMBO_STEP = 0.02
# Giới hạn hợp lý cho danh sách lần bấm gửi lên: nhiều hơn là bấm bừa hoặc gửi bằng máy.
MAX_TAPS_PER_NOTE = 3
MAX_TAPS_SLACK = 50
# Hai lần bấm cùng làn cách nhau dưới mức này là ngoài khả năng người thật (bàn phím auto-repeat khoảng 30 ms).
MIN_TAP_INTERVAL_SEC = 0.025

# (midi, số phách) theo nhịp 3/4, giọng Đô trưởng, bắt đầu bằng hai nốt lấy đà (đủ 25 nốt, 25 phách).
MELODY: tuple[tuple[int, float], ...] = (
    (67, 0.75), (67, 0.25),
    (69, 1), (67, 1), (72, 1),
    (71, 2), (67, 0.75), (67, 0.25),
    (69, 1), (67, 1), (74, 1),
    (72, 2), (67, 0.75), (67, 0.25),
    (79, 1), (76, 1), (72, 1),
    (71, 1), (69, 1), (77, 0.75), (77, 0.25),
    (76, 1), (72, 1), (74, 1),
    (72, 3),
)  # fmt: skip
ROUND_BEATS = 25
ROUNDS = 4
MIN_ARROW_BEATS = 0.5
LANE_OF_MIDI = {67: 0, 69: 1, 71: 2, 72: 3, 74: 2, 76: 1, 77: 0, 79: 2}

# Đệm kiểu oom-pah-pah, mỗi ô nhịp ba phách, từ phách thứ 2 của bài (sau nốt lấy đà): (nốt trầm, hợp âm phách 2, phách 3).
_C = (48, (55, 60, 64))
_G = (43, (55, 59, 62))
_F = (41, (53, 57, 60))
BARS: tuple[tuple[int, tuple[int, ...], tuple[int, ...]], ...] = (
    (_C[0], _C[1], _C[1]),
    (_G[0], _G[1], _G[1]),
    (_G[0], _G[1], _G[1]),
    (_C[0], _C[1], _C[1]),
    (_C[0], _C[1], _C[1]),
    (_F[0], _F[1], _F[1]),
    (_C[0], _C[1], _G[1]),
    (_C[0], _C[1], _C[1]),
)

START_BPM = 100.0
END_BPM = 200.0
EASY_SEC = ROUND_BEATS * 60.0 / START_BPM  # = 15 giây
RAMP_BEATS = ROUND_BEATS * (ROUNDS - 1)
# Thời gian mũi tên đi từ mép trên xuống vòng bấm: giữ nguyên ở vòng đầu, ngắn dần khi tăng tốc (mũi tên rơi nhanh hơn).
START_APPROACH_SEC = 1.6
END_APPROACH_SEC = 1.0


@dataclass(frozen=True)
class ChartNote:
    t: float
    lane: int
    approach: float = START_APPROACH_SEC


@dataclass(frozen=True)
class Tap:
    t: float
    lane: int


@dataclass
class ScoreResult:
    score: int
    max_combo: int
    perfect: int
    good: int
    miss: int
    extra: int
    accuracy: float
    # Độ lệch tuyệt đối trung bình (ms) của các mũi tên trúng; None nếu không trúng mũi tên nào. Tiêu chí phụ khi bằng điểm.
    mean_error_ms: float | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "score": self.score,
            "maxCombo": self.max_combo,
            "perfect": self.perfect,
            "good": self.good,
            "miss": self.miss,
            "extra": self.extra,
            "accuracy": round(self.accuracy, 4),
            "meanErrorMs": self.mean_error_ms,
        }


def beat_time(beat: float) -> float:
    """Giây tại phách thứ `beat`. Sau vòng đầu nhịp tăng tuyến tính theo phách, nên thời gian là tích phân 60/bpm."""
    if beat <= ROUND_BEATS:
        return beat * 60.0 / START_BPM
    x = beat - ROUND_BEATS
    bpm = START_BPM + (END_BPM - START_BPM) * x / RAMP_BEATS
    return EASY_SEC + 60.0 * RAMP_BEATS / (END_BPM - START_BPM) * math.log(bpm / START_BPM)


def _approach(beat: float) -> float:
    progress = min(1.0, max(0.0, (beat - ROUND_BEATS) / RAMP_BEATS))
    return round(START_APPROACH_SEC + (END_APPROACH_SEC - START_APPROACH_SEC) * progress, 3)


def build_chart() -> list[ChartNote]:
    out: list[ChartNote] = []
    for r in range(ROUNDS):
        beat = float(r * ROUND_BEATS)
        for midi, length in MELODY:
            if length >= MIN_ARROW_BEATS:
                out.append(ChartNote(round(beat_time(beat), 3), LANE_OF_MIDI[midi], _approach(beat)))
            beat += length
    return out


def build_sound() -> list[dict[str, Any]]:
    """Mọi nốt máy tự chơi (giai điệu + đệm), sắp theo thời gian."""
    out: list[dict[str, Any]] = []

    def add(midi: int, start: float, beats: float, velocity: float, hold: float = 0.92) -> None:
        t0 = beat_time(start)
        out.append({"midi": midi, "t": round(t0, 3), "duration": round((beat_time(start + beats) - t0) * hold, 3), "velocity": velocity})

    for r in range(ROUNDS):
        origin = float(r * ROUND_BEATS)
        beat = origin
        for midi, length in MELODY:
            add(midi, beat, length, 0.85)
            beat += length
        for i, (bass, second, third) in enumerate(BARS):
            bar = origin + 1 + 3 * i
            add(bass, bar, 1, 0.55)
            for m in second:
                add(m, bar + 1, 0.8, 0.36)
            for m in third:
                add(m, bar + 2, 0.8, 0.36)
    out.sort(key=lambda n: n["t"])
    return out


CHART: list[ChartNote] = build_chart()
SOUND: list[dict[str, Any]] = build_sound()
DURATION_SEC: float = round(beat_time(ROUND_BEATS * ROUNDS), 3)


def build_song_data() -> dict[str, Any]:
    """Bản ghi bài hát của game. Chỉ để bảng điểm có khóa ngoại (`core_piano_songs`); bài này riêng tư, ẩn khỏi thư viện."""
    tracks = {
        "melody": [n for n in SOUND if n["velocity"] == 0.85],
        "accompaniment": [n for n in SOUND if n["velocity"] != 0.85],
    }
    return {
        "schemaVersion": 1,
        "id": GAME_SONG_ID,
        "meta": {
            "title": GAME_TITLE,
            "artist": "Patty Hill, Mildred Hill",
            "source": "demo",
            "durationSec": DURATION_SEC,
            "bpm": START_BPM,
            "timeSignature": [3, 4],
            "key": "C major",
        },
        "beats": [round(beat_time(b), 3) for b in range(ROUND_BEATS * ROUNDS + 1)],
        "downbeats": [round(beat_time(1 + 3 * i + ROUND_BEATS * r), 3) for r in range(ROUNDS) for i in range(len(BARS))],
        "tracks": [
            {
                "id": role,
                "name": "Giai điệu" if role == "melody" else "Đệm",
                "role": role,
                "notes": [
                    {"id": f"{role}-{i}", "midi": n["midi"], "start": n["t"], "duration": n["duration"], "velocity": n["velocity"], "hand": "right" if role == "melody" else "left", "finger": None}
                    for i, n in enumerate(notes)
                ],
            }
            for role, notes in tracks.items()
        ],
        "chords": [],
        "arrangements": {"piano": {}, "guitar": []},
    }


def chart_to_dict() -> dict[str, Any]:
    return {
        "songId": GAME_SONG_ID,
        "title": GAME_TITLE,
        "notes": [{"t": n.t, "lane": n.lane, "approachSec": n.approach} for n in CHART],
        "sound": SOUND,
        "count": len(CHART),
        "durationSec": DURATION_SEC,
        "easySec": EASY_SEC,
        "maxScore": max_score(len(CHART)),
        "windows": {"perfectSec": PERFECT_SEC, "goodSec": GOOD_SEC},
    }


def combo_multiplier(combo: int) -> float:
    return 1.0 + min(combo, COMBO_CAP) * COMBO_STEP


def max_score(count: int) -> int:
    total = 0.0
    for i in range(count):
        total += PERFECT_POINTS * combo_multiplier(i)
    return int(round(total))


def score_taps(chart: Sequence[ChartNote], taps: Sequence[Tap]) -> ScoreResult:
    """Chấm tất định. Điểm cộng dồn theo float rồi làm tròn một lần ở cuối (web làm y hệt)."""
    hit = [False] * len(chart)
    # Chỉ số mũi tên theo làn, theo thứ tự thời gian, để tìm "mũi tên chưa trúng gần nhất".
    by_lane: list[list[int]] = [[] for _ in range(LANES)]
    for i, n in enumerate(chart):
        by_lane[n.lane].append(i)

    total = 0.0
    combo = 0
    max_combo = 0
    perfect = good = extra = 0
    total_error = 0.0
    for tap in sorted(taps, key=lambda x: x.t):
        if not 0 <= tap.lane < LANES:
            continue
        best = -1
        best_d = GOOD_SEC + 1e-9
        for i in by_lane[tap.lane]:
            if hit[i]:
                continue
            d = abs(chart[i].t - tap.t)
            if d <= GOOD_SEC and d < best_d:
                best, best_d = i, d
            if chart[i].t - tap.t > GOOD_SEC:
                break
        if best < 0:
            extra += 1
            combo = 0
            total = max(0.0, total - EXTRA_TAP_PENALTY)
            continue
        hit[best] = True
        total_error += best_d
        points = PERFECT_POINTS if best_d <= PERFECT_SEC else GOOD_POINTS
        if best_d <= PERFECT_SEC:
            perfect += 1
        else:
            good += 1
        total += points * combo_multiplier(combo)
        combo += 1
        max_combo = max(max_combo, combo)

    miss = len(chart) - perfect - good
    accuracy = (perfect + 0.6 * good) / len(chart) if chart else 0.0
    hits = perfect + good
    mean_error_ms = round(total_error / hits * 1000, 3) if hits else None
    return ScoreResult(int(round(total)), max_combo, perfect, good, miss, extra, accuracy, mean_error_ms)


def validate_taps(chart: Sequence[ChartNote], taps: Sequence[Tap], duration_sec: float) -> str | None:
    """Trả về lý do từ chối (tiếng Việt) nếu danh sách lần bấm không giống người thật chơi; None nếu chấp nhận."""
    if len(taps) > len(chart) * MAX_TAPS_PER_NOTE + MAX_TAPS_SLACK:
        return "Số lần bấm nhiều bất thường"
    last_by_lane: dict[int, float] = {}
    prev_t = -1e9
    for tap in taps:
        if tap.t < prev_t:
            return "Danh sách lần bấm không theo thứ tự thời gian"
        prev_t = tap.t
        if tap.t < -2.0 or tap.t > duration_sec + 2.0:
            return "Lần bấm nằm ngoài thời gian bài"
        if not 0 <= tap.lane < LANES:
            return "Làn không hợp lệ"
        last = last_by_lane.get(tap.lane)
        if last is not None and tap.t - last < MIN_TAP_INTERVAL_SEC:
            return "Hai lần bấm cùng làn quá sát nhau"
        last_by_lane[tap.lane] = tap.t
    return None

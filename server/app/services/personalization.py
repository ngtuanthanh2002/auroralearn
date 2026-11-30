"""Cá nhân hóa bằng thống kê minh bạch (không ML).

Mô hình năng lực: TRUNG BÌNH CÓ TRỌNG SỐ SUY GIẢM THEO THỜI GIAN + làm mượt Beta prior.
- Mỗi nốt kỳ vọng (hit / wrong / missed) là một lần thử của các kỹ năng liên quan
  (tay, pitch class, quãng tám, quãng nhảy từ nốt trước, loại trường độ). `extra` không gắn kỹ năng.
- Trọng số buổi tập: w = 0.5 ** (tuổi_ngày / half_life_days).
- weightedAccuracy = Σw·đúng / Σw ; mastery = (Σw·đúng + α) / (Σw + α + β).
  α=β=1 kéo kỹ năng ít dữ liệu về 0.5 thay vì 0 hoặc 1.
Chọn cách này thay vì BKT vì mỗi buổi tập có hàng trăm nốt (BKT bão hòa rất nhanh và khó giải thích
cho người học), còn trung bình trượt cho con số dễ hiểu ("độ chính xác gần đây 72%").
MỌI ngưỡng/tham số dưới đây là giá trị khởi điểm, cần tinh chỉnh bằng dữ liệu người dùng thật.
"""

from __future__ import annotations

import math
from bisect import bisect_right
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Iterable, Optional

from app.models import PracticeSession, iso_utc

PITCH_CLASS_LABELS = [
    "Đô (C)", "Đô# (C#)", "Rê (D)", "Rê# (D#)", "Mi (E)", "Fa (F)",
    "Fa# (F#)", "Sol (G)", "Sol# (G#)", "La (A)", "La# (A#)", "Si (B)",
]
HAND_LABELS = {"left": "Tay trái", "right": "Tay phải"}
DIFFICULTY_ORDER = ["easy", "normal", "hard"]
DIFFICULTY_VI = {"easy": "dễ", "normal": "vừa", "hard": "khó"}

# (key, nhãn, cận trên số nửa cung)
INTERVAL_BUCKETS = [
    ("same", "Lặp lại cùng nốt (0 nửa cung)", 0),
    ("step", "Liền bậc (1–2 nửa cung)", 2),
    ("third", "Quãng 3 (3–4 nửa cung)", 4),
    ("fourth_fifth", "Quãng 4–5 (5–7 nửa cung)", 7),
    ("sixth_octave", "Quãng 6–8 (8–12 nửa cung)", 12),
    ("wide", "Nhảy hơn 1 quãng tám (>12 nửa cung)", math.inf),
]
# (key, nhãn, cận trên độ dài tính theo phách) - có dung sai nhỏ cho làm tròn
RHYTHM_BUCKETS = [
    ("le_quarter_beat", "≤ 1/4 phách", 0.26),
    ("le_half_beat", "1/4–1/2 phách", 0.51),
    ("le_one_beat", "1/2–1 phách", 1.01),
    ("le_two_beats", "1–2 phách", 2.01),
    ("long", "> 2 phách", math.inf),
]
SAME_ONSET_TOL = 1e-3


@dataclass(frozen=True)
class PersonalizationParams:
    half_life_days: float = 14.0
    prior_alpha: float = 1.0
    prior_beta: float = 1.0
    min_attempts: int = 5  # số lần thử tối thiểu để xếp vào "kỹ năng yếu"
    tempo_success_overall: float = 80.0  # điểm tối thiểu để tính là "đạt" ở một tempoFactor
    on_time_tolerance_sec: float = 0.02  # |meanOffset| nhỏ hơn -> coi là không có xu hướng sớm/muộn
    # --- gợi ý ---
    recent_sessions: int = 3
    window_measures: int = 2
    min_window_notes: int = 6
    weak_error_rate: float = 0.25
    wait_mode_error_rate: float = 0.5
    slow_down_step: float = 0.2
    tempo_step: float = 0.1
    min_tempo: float = 0.5
    max_tempo: float = 1.0
    promote_overall: float = 90.0
    promote_sessions: int = 2
    demote_overall: float = 60.0
    wait_overall: float = 40.0
    next_difficulty_tempo: float = 0.8
    review_good_overall: float = 80.0
    review_intervals_days: tuple[int, ...] = (1, 2, 4, 7, 15, 30)


DEFAULT_PARAMS = PersonalizationParams()


# ----------------------------------------------------------------------------- dữ liệu bài hát


@dataclass(frozen=True)
class NoteInfo:
    start: float
    duration: float
    hand: Optional[str]


@dataclass
class SongInfo:
    id: str
    title: str
    duration: float
    bpm: float
    time_signature: tuple[int, int]
    beats: list[float]
    downbeats: list[float]
    notes: dict[str, NoteInfo] = field(default_factory=dict)

    @classmethod
    def from_song_data(cls, song_id: str, title: str, data: dict[str, Any]) -> "SongInfo":
        meta = data.get("meta") or {}
        ts = meta.get("timeSignature") or [4, 4]
        notes: dict[str, NoteInfo] = {}

        def collect(note_list: Iterable[dict[str, Any]]) -> None:
            for n in note_list:
                if "id" in n and n["id"] not in notes:
                    notes[n["id"]] = NoteInfo(float(n["start"]), float(n["duration"]), n.get("hand"))

        for track in data.get("tracks") or []:
            collect(track.get("notes") or [])
        # Người chơi có thể tập bản phối (arrangement) có id nốt riêng.
        for arr in ((data.get("arrangements") or {}).get("piano") or {}).values():
            collect(arr.get("notes") or [])
        return cls(
            id=song_id,
            title=title,
            duration=float(meta.get("durationSec") or 0.0),
            bpm=float(meta.get("bpm") or 120.0),
            time_signature=(int(ts[0]), int(ts[1])),
            beats=sorted(float(b) for b in data.get("beats") or []),
            downbeats=sorted(float(b) for b in data.get("downbeats") or []),
            notes=notes,
        )

    def beat_length_at(self, t: float) -> float:
        fallback = 60.0 / self.bpm if self.bpm > 0 else 0.5
        if len(self.beats) < 2:
            return fallback
        i = max(0, min(bisect_right(self.beats, t) - 1, len(self.beats) - 2))
        span = self.beats[i + 1] - self.beats[i]
        return span if span > 0 else fallback

    def measure_starts(self) -> list[float]:
        """Mốc bắt đầu các ô nhịp (tính cả ô lấy đà trước downbeat đầu tiên nếu có)."""
        if self.downbeats:
            starts = list(self.downbeats)
        elif self.beats:
            num = max(1, self.time_signature[0])
            starts = self.beats[::num]
        else:
            length = max(1, self.time_signature[0]) * (60.0 / self.bpm if self.bpm > 0 else 0.5)
            count = max(1, math.ceil(self.duration / length)) if self.duration > 0 else 1
            starts = [i * length for i in range(count)]
        if starts[0] > SAME_ONSET_TOL:
            starts = [0.0] + starts
        return starts


# ----------------------------------------------------------------------------- tích lũy


@dataclass
class _Acc:
    attempts: int = 0
    correct: int = 0
    w_total: float = 0.0
    w_correct: float = 0.0

    def add(self, ok: bool, w: float) -> None:
        self.attempts += 1
        self.w_total += w
        if ok:
            self.correct += 1
            self.w_correct += w

    def to_dict(self, key: str, label: str, p: PersonalizationParams) -> dict[str, Any]:
        return {
            "skill": key,
            "label": label,
            "attempts": self.attempts,
            "correct": self.correct,
            "accuracy": _round(self.correct / self.attempts) if self.attempts else None,
            "weightedAccuracy": _round(self.w_correct / self.w_total) if self.w_total > 0 else None,
            "mastery": _round((self.w_correct + p.prior_alpha) / (self.w_total + p.prior_alpha + p.prior_beta)),
        }


def _round(x: float, nd: int = 4) -> float:
    return round(float(x), nd)


def _fmt(x: float) -> str:
    return str(int(round(x))) if abs(x - round(x)) < 1e-9 else f"{x:.1f}"


def _pct(x: float) -> str:
    # làm tròn nửa lên (round() của Python làm tròn về số chẵn: round(62.5) == 62)
    return f"{math.floor(x * 100 + 0.5):d}%"


def session_weight(started_at: datetime, now: datetime, p: PersonalizationParams) -> float:
    age_days = max(0.0, (now - started_at).total_seconds() / 86400.0)
    return 0.5 ** (age_days / p.half_life_days)


def interval_bucket(semitones: int) -> tuple[str, str]:
    for key, label, upper in INTERVAL_BUCKETS:
        if semitones <= upper:
            return key, label
    raise AssertionError("unreachable")


def rhythm_bucket(beats_len: float) -> tuple[str, str]:
    for key, label, upper in RHYTHM_BUCKETS:
        if beats_len <= upper:
            return key, label
    raise AssertionError("unreachable")


def _octave_label(octave: int) -> str:
    return f"Quãng tám {octave} (C{octave}–B{octave})"


# ----------------------------------------------------------------------------- hồ sơ


def build_profile(
    sessions: list[PracticeSession],
    songs: dict[str, SongInfo],
    now: datetime,
    p: PersonalizationParams = DEFAULT_PARAMS,
) -> dict[str, Any]:
    sessions = sorted(sessions, key=lambda s: s.started_at)
    cats: dict[str, dict[Any, _Acc]] = {k: {} for k in ("hand", "pitchClass", "octave", "interval", "rhythm")}
    labels: dict[tuple[str, Any], str] = {}
    finger_all = _Acc()
    finger_by_hand: dict[str, _Acc] = {}
    extra_notes = 0
    w_sum = overall_wsum = 0.0
    t_w = t_mean = t_std = t_ontime = t_drift = 0.0
    timing_sessions = 0
    best_tempo: Optional[dict[str, Any]] = None
    best_by_song: dict[str, dict[str, Any]] = {}

    def add(cat: str, key: Any, label: str, ok: bool, w: float) -> None:
        cats[cat].setdefault(key, _Acc()).add(ok, w)
        labels[(cat, key)] = label

    for s in sessions:
        w = session_weight(s.started_at, now, p)
        song = songs.get(s.song_id)
        # Điểm trung bình chỉ tính buổi CHẤM ĐIỂM: chế độ chờ luôn gõ đúng mới đi tiếp nên điểm không so sánh được.
        # Buổi chế độ chờ vẫn được dùng cho thống kê từng nốt (cao độ, quãng, trường độ) ở phần dưới.
        if s.mode == "play":
            w_sum += w
            overall_wsum += w * s.overall

        timing = s.timing or {}
        count = int(timing.get("count") or 0)
        if count > 0:
            ww = w * count
            t_w += ww
            t_mean += ww * float(timing.get("meanOffset") or 0.0)
            t_std += ww * float(timing.get("stdOffset") or 0.0)
            t_ontime += ww * float(timing.get("onTimeRatio") or 0.0)
            t_drift += ww * float(timing.get("driftSlope") or 0.0)
            timing_sessions += 1

        if s.mode == "play" and s.overall >= p.tempo_success_overall:
            entry = {
                "tempoFactor": s.tempo_factor,
                "difficulty": s.difficulty,
                "overall": s.overall,
                "songId": s.song_id,
                "startedAt": iso_utc(s.started_at),
            }
            if best_tempo is None or s.tempo_factor > best_tempo["tempoFactor"]:
                best_tempo = entry
            cur = best_by_song.get(s.song_id)
            if cur is None or s.tempo_factor > cur["tempoFactor"]:
                best_by_song[s.song_id] = entry

        expected: list[tuple[str, float, int, bool]] = []
        for ev in s.note_events or []:
            kind = ev.get("kind")
            exp_id = ev.get("expectedId")
            info = song.notes.get(exp_id) if (song and exp_id) else None
            hand = ev.get("hand") or (info.hand if info else None)

            sf, df = ev.get("suggestedFinger"), ev.get("detectedFinger")
            if sf is not None and df is not None:
                finger_all.add(sf == df, w)
                if hand in HAND_LABELS:
                    finger_by_hand.setdefault(hand, _Acc()).add(sf == df, w)

            if kind == "extra":
                extra_notes += 1
                continue
            if kind not in ("hit", "wrong", "missed"):
                continue
            # Chế độ chờ: nốt chưa tới lượt KHÔNG phải nốt bị sót. Web trước 2026-09-19 gửi MỌI nốt của buổi chờ là
            # "missed" (không ghi nốt đã chơi) nên trang Tiến độ báo 0%; bỏ qua để sửa cả dữ liệu cũ đã lưu.
            if s.mode == "wait" and kind == "missed":
                continue
            ok = kind == "hit"
            midi = ev.get("expectedMidi")
            start = ev.get("expectedStart")
            if start is None and info is not None:
                start = info.start

            if hand in HAND_LABELS:
                add("hand", hand, HAND_LABELS[hand], ok, w)
            if midi is not None:
                midi = int(midi)
                add("pitchClass", midi % 12, PITCH_CLASS_LABELS[midi % 12], ok, w)
                octave = midi // 12 - 1
                add("octave", octave, _octave_label(octave), ok, w)
            if info is not None and song is not None:
                beats_len = info.duration / song.beat_length_at(info.start)
                key, label = rhythm_bucket(beats_len)
                add("rhythm", key, label, ok, w)
            if midi is not None and start is not None:
                expected.append((hand or "any", float(start), midi, ok))

        # Quãng nhảy: so với nhóm nốt khởi phát ngay trước đó trong cùng tay.
        by_hand: dict[str, list[tuple[float, int, bool]]] = {}
        for h, start, midi, ok in expected:
            by_hand.setdefault(h, []).append((start, midi, ok))
        for items in by_hand.values():
            items.sort()
            prev_group: list[int] = []
            cur_group: list[int] = []
            cur_start: Optional[float] = None
            for start, midi, ok in items:
                if cur_start is None or start - cur_start > SAME_ONSET_TOL:
                    if cur_group:
                        prev_group = cur_group
                    cur_group = []
                    cur_start = start
                cur_group.append(midi)
                if prev_group:
                    semis = min(abs(midi - q) for q in prev_group)
                    key, label = interval_bucket(semis)
                    add("interval", key, label, ok, w)

    def skill_list(cat: str, order: list[Any]) -> list[dict[str, Any]]:
        return [cats[cat][k].to_dict(str(k), labels[(cat, k)], p) for k in order if k in cats[cat]]

    skills = {
        "hand": skill_list("hand", ["left", "right"]),
        "pitchClass": skill_list("pitchClass", list(range(12))),
        "octave": skill_list("octave", sorted(cats["octave"])),
        "interval": skill_list("interval", [b[0] for b in INTERVAL_BUCKETS]),
        "rhythm": skill_list("rhythm", [b[0] for b in RHYTHM_BUCKETS]),
    }
    weak = sorted(
        (
            {**item, "category": cat}
            for cat, items in skills.items()
            for item in items
            if item["attempts"] >= p.min_attempts
        ),
        key=lambda d: (d["mastery"], -d["attempts"]),
    )[:5]

    timing_out: dict[str, Any] = {"sessions": timing_sessions}
    if t_w > 0:
        mean_offset = t_mean / t_w
        tendency = "on_time"
        if mean_offset > p.on_time_tolerance_sec:
            tendency = "late"
        elif mean_offset < -p.on_time_tolerance_sec:
            tendency = "early"
        timing_out.update(
            {
                "meanOffset": _round(mean_offset),
                "steadiness": _round(t_std / t_w),  # stdOffset trung bình (giây), càng nhỏ càng đều tay
                "onTimeRatio": _round(t_ontime / t_w),
                "driftSlope": _round(t_drift / t_w, 6),
                "tendency": tendency,
            }
        )

    def finger_dict(acc: _Acc) -> dict[str, Any]:
        return {
            "attempts": acc.attempts,
            "correct": acc.correct,
            "accuracy": _round(acc.correct / acc.attempts) if acc.attempts else None,
            "weightedAccuracy": _round(acc.w_correct / acc.w_total) if acc.w_total > 0 else None,
        }

    return {
        "sessionCount": len(sessions),
        "playSessionCount": sum(1 for s in sessions if s.mode == "play"),
        "waitSessionCount": sum(1 for s in sessions if s.mode == "wait"),
        "totalPracticeSec": _round(sum(s.duration_sec for s in sessions), 3),
        "lastPracticedAt": iso_utc(sessions[-1].started_at) if sessions else None,
        "weightedOverall": _round(overall_wsum / w_sum, 2) if w_sum > 0 else None,
        "extraNotes": extra_notes,
        "skills": skills,
        "weakestSkills": weak,
        "timing": timing_out,
        "tempo": {
            "successThreshold": p.tempo_success_overall,
            "maxTempoFactor": best_tempo["tempoFactor"] if best_tempo else None,
            "best": best_tempo,
            "bySong": [best_by_song[k] for k in sorted(best_by_song)],
        },
        "fingering": (
            {**finger_dict(finger_all), "byHand": {h: finger_dict(a) for h, a in sorted(finger_by_hand.items())}}
            if finger_all.attempts
            else None
        ),
        "model": {
            "type": "time_decayed_accuracy_beta_prior",
            "halfLifeDays": p.half_life_days,
            "priorAlpha": p.prior_alpha,
            "priorBeta": p.prior_beta,
            "note": "Tham số là giá trị khởi điểm, cần tinh chỉnh",
        },
    }


# ----------------------------------------------------------------------------- gợi ý


def _weak_segment(song: SongInfo, recent: list[PracticeSession], p: PersonalizationParams) -> Optional[dict[str, Any]]:
    starts = song.measure_starts()
    n_meas = len(starts)
    errors = [0] * n_meas
    totals = [0] * n_meas
    for s in recent:
        for ev in s.note_events or []:
            kind = ev.get("kind")
            if kind not in ("hit", "wrong", "missed"):
                continue
            start = ev.get("expectedStart")
            if start is None:
                info = song.notes.get(ev.get("expectedId") or "")
                start = info.start if info else None
            if start is None:
                continue
            idx = max(0, bisect_right(starts, float(start) + 1e-6) - 1)
            totals[idx] += 1
            if kind != "hit":
                errors[idx] += 1

    width = max(1, min(p.window_measures, n_meas))
    best: Optional[tuple[float, int, int, int]] = None  # (rate, errors, total, i)
    for i in range(n_meas - width + 1):
        e = sum(errors[i : i + width])
        n = sum(totals[i : i + width])
        if n < p.min_window_notes or e == 0:
            continue
        rate = e / n
        if best is None or (rate, e) > (best[0], best[1]):
            best = (rate, e, n, i)
    if best is None or best[0] < p.weak_error_rate:
        return None

    rate, e, n, i = best
    last = recent[-1]
    j = i + width - 1
    range_start = starts[i]
    range_end = starts[j + 1] if j + 1 < n_meas else max(song.duration, starts[j])
    tempo = max(p.min_tempo, round(last.tempo_factor - p.slow_down_step, 2))
    mode = "wait" if rate >= p.wait_mode_error_rate else "play"
    measures = f"Ô nhịp {i + 1}" if width == 1 else f"Ô nhịp {i + 1}–{j + 1}"
    reason = (
        f"{measures} bị sai hoặc thiếu {e}/{n} nốt ({_pct(rate)}) trong {len(recent)} buổi tập gần nhất. "
        f"Nên tập riêng đoạn này ở {_pct(tempo)} tốc độ" + (", chế độ chờ." if mode == "wait" else ".")
    )
    return {
        "kind": "weak_segment",
        "songId": song.id,
        "title": song.title,
        "rangeStart": round(range_start, 3),
        "rangeEnd": round(range_end, 3),
        "difficulty": last.difficulty,
        "tempoFactor": tempo,
        "mode": mode,
        "reason": reason,
        "details": {
            "measureFrom": i + 1,
            "measureTo": j + 1,
            "errors": e,
            "notes": n,
            "errorRate": _round(rate),
            "sessionsUsed": len(recent),
        },
    }


def _progression(song: SongInfo, ss: list[PracticeSession], p: PersonalizationParams) -> Optional[dict[str, Any]]:
    last = ss[-1]
    diff = last.difficulty
    tempo = last.tempo_factor
    same = [s for s in ss if s.difficulty == diff and s.mode == "play"]
    recent_same = same[-p.promote_sessions :]
    base = {
        "songId": song.id,
        "title": song.title,
        "rangeStart": round(last.range_start, 3),
        "rangeEnd": round(last.range_end, 3),
    }
    if (
        last.mode == "play"
        and len(recent_same) == p.promote_sessions
        and recent_same[-1] is last
        and all(s.overall >= p.promote_overall for s in recent_same)
    ):
        scores = ", ".join(_fmt(s.overall) for s in recent_same)
        head = (
            f"{len(recent_same)} buổi chơi gần nhất ở độ khó {DIFFICULTY_VI.get(diff, diff)} đạt {scores} điểm "
            f"(ngưỡng {_fmt(p.promote_overall)}) ở {_pct(tempo)} tốc độ"
        )
        if tempo < p.max_tempo - 1e-9:
            new_tempo = min(p.max_tempo, round(tempo + p.tempo_step, 2))
            return {**base, "kind": "tempo_up", "difficulty": diff, "tempoFactor": new_tempo, "mode": "play",
                    "reason": f"{head} → tăng lên {_pct(new_tempo)} tốc độ."}
        if diff != DIFFICULTY_ORDER[-1]:
            new_diff = DIFFICULTY_ORDER[DIFFICULTY_ORDER.index(diff) + 1]
            return {**base, "kind": "difficulty_up", "difficulty": new_diff, "tempoFactor": p.next_difficulty_tempo,
                    "mode": "play",
                    "reason": f"{head} → chuyển lên độ khó {DIFFICULTY_VI[new_diff]}, bắt đầu ở {_pct(p.next_difficulty_tempo)} tốc độ."}
        return None

    if last.overall < p.demote_overall:
        new_diff, new_tempo = diff, tempo
        if tempo > p.min_tempo + 1e-9:
            new_tempo = max(p.min_tempo, round(tempo - p.tempo_step, 2))
            action = f"giảm xuống {_pct(new_tempo)} tốc độ"
            kind = "tempo_down"
        elif diff in DIFFICULTY_ORDER and DIFFICULTY_ORDER.index(diff) > 0:
            new_diff = DIFFICULTY_ORDER[DIFFICULTY_ORDER.index(diff) - 1]
            action = f"chuyển về độ khó {DIFFICULTY_VI[new_diff]}"
            kind = "difficulty_down"
        else:
            if last.mode == "wait":
                return None
            action = "dùng chế độ chờ"
            kind = "wait_mode"
        mode = "wait" if (last.overall < p.wait_overall or kind == "wait_mode") else last.mode
        if mode == "wait" and kind != "wait_mode" and last.mode != "wait":
            action += ", chế độ chờ"
        reason = (
            f"Buổi tập gần nhất đạt {_fmt(last.overall)} điểm (dưới ngưỡng {_fmt(p.demote_overall)}) ở {_pct(tempo)} tốc độ, "
            f"độ khó {DIFFICULTY_VI.get(diff, diff)} → {action}."
        )
        return {**base, "kind": kind, "difficulty": new_diff, "tempoFactor": new_tempo, "mode": mode, "reason": reason}
    return None


def _review(song: SongInfo, ss: list[PracticeSession], now: datetime, p: PersonalizationParams) -> Optional[dict[str, Any]]:
    last = ss[-1]
    streak = 0
    for s in reversed(ss):
        if s.overall >= p.review_good_overall:
            streak += 1
        else:
            break
    intervals = p.review_intervals_days
    interval = intervals[min(streak, len(intervals) - 1)]
    due = last.started_at + timedelta(days=interval)
    if now < due:
        return None
    days_since = int((now - last.started_at).total_seconds() // 86400)
    reason = (
        f"Đã {days_since} ngày kể từ buổi tập gần nhất ({last.started_at:%d/%m/%Y}, {_fmt(last.overall)} điểm). "
        f"Chuỗi {streak} buổi liên tiếp đạt ≥ {_fmt(p.review_good_overall)} điểm → khoảng ôn {interval} ngày; đã đến hạn ôn lại."
    )
    return {
        "kind": "review",
        "songId": song.id,
        "title": song.title,
        "rangeStart": 0.0,
        "rangeEnd": round(song.duration, 3),
        "difficulty": last.difficulty,
        "tempoFactor": last.tempo_factor,
        "mode": last.mode,
        "reason": reason,
        "details": {
            "streak": streak,
            "intervalDays": interval,
            "dueAt": iso_utc(due),
            "daysSinceLast": days_since,
            "overdueSec": round((now - due).total_seconds(), 0),
        },
    }


def build_recommendations(
    sessions: list[PracticeSession],
    songs: dict[str, SongInfo],
    now: datetime,
    p: PersonalizationParams = DEFAULT_PARAMS,
    limit: int = 20,
) -> list[dict[str, Any]]:
    by_song: dict[str, list[PracticeSession]] = {}
    for s in sorted(sessions, key=lambda s: s.started_at):
        by_song.setdefault(s.song_id, []).append(s)

    weak, progress, review = [], [], []
    for song_id, ss in by_song.items():
        song = songs.get(song_id)
        if song is None:
            continue
        w = _weak_segment(song, ss[-p.recent_sessions :], p)
        if w:
            weak.append(w)
        g = _progression(song, ss, p)
        if g:
            progress.append(g)
        r = _review(song, ss, now, p)
        if r:
            review.append(r)

    weak.sort(key=lambda x: (-x["details"]["errorRate"], -x["details"]["errors"]))
    review.sort(key=lambda x: -x["details"]["overdueSec"])
    return (weak + progress + review)[:limit]

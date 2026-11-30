"""Hợp đồng dùng chung với server: dựng `Song` hoàn chỉnh từ danh sách nốt thô.

Dùng cho cả nguồn MIDI/MusicXML (server, không AI) và audio (Kaggle, sau khi chép nốt).
Chỉ phụ thuộc numpy/pydantic - KHÔNG import thư viện AI.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import replace
from typing import Sequence

import numpy as np

from .. import PIPELINE_VERSION
from ..schema import (
    AnalysisInfo,
    Arrangements,
    ChordEvent,
    PianoArrangement,
    Song,
    SongMeta,
    SongNote,
    SongSource,
    SongTrack,
)
from .arrange import arrange_piano, guitar_events
from .chords import NO_CHORD, parse_chord_label, recognize_chords, voice_chord
from .fingering import suggest_fingering
from .hands import assign_hands
from .key import estimate_key_from_notes
from .melody import skyline_indices
from .notes import RawNote
from .quantize import (
    grid_beats_per_bar,
    beats_from_bpm,
    dedupe_notes,
    estimate_tempo_from_onsets,
    extend_beats,
    median_bpm,
    quantize_notes,
)

__all__ = ["RawNote", "build_song_from_notes"]

MELODY_TRACK_ID = "melody"
ACCOMPANIMENT_TRACK_ID = "accompaniment"
# 12 ô/phách: phủ cả móc kép (3 ô) và chùm ba (4 ô). Đo 2026-09-15 (`tools/analyzer-eval/transcription_eval.py quantize`,
# 20 đoạn 60 s MAESTRO test, chọn trên m00-m09, báo trên m10-m19, F onset mir_eval so với MIDI chuẩn): nốt thô 0.733;
# 4 ô (cũ) 0.635; 8 ô 0.715; 12 ô 0.725; 16 ô 0.729; lưới thích nghi theo độ dài ô ≤ 100/125 ms 0.704/0.701.
# Theo đúng quy tắc chọn trên m00-m09 thì 16 ô thắng (0.709 vs 0.708 của 12 ô, chênh 0.001, không đáng kể); chọn 12 vì
# 16 ô không biểu diễn được chùm ba. Lỗi lớn nhất của 4 ô: beat_this bắt phách chậm (1.1-1.6 s/phách) → ô lưới 280-400 ms
# kéo lệch nốt nhanh.
QUANTIZE_SUBDIVISIONS = 12
DEFAULT_TIME_SIGNATURE: tuple[int, int] = (4, 4)
PLAUSIBLE_BEATS_PER_BAR = (2, 3, 4, 6)
MAX_IRREGULAR_BAR_RATIO = 0.3  # tỉ lệ ô nhịp lệch tối đa trước khi bỏ downbeat - giá trị khởi điểm, cần tinh chỉnh


def _sanitize(notes: Sequence[RawNote], warnings: list[str]) -> list[RawNote]:
    out: list[RawNote] = []
    dropped = 0
    for n in notes:
        if not (0 <= int(n.midi) <= 127) or not np.isfinite(n.start) or not np.isfinite(n.duration) or n.duration <= 0:
            dropped += 1
            continue
        out.append(
            RawNote(
                midi=int(n.midi),
                start=max(0.0, float(n.start)),
                duration=float(n.duration),
                velocity=float(np.clip(n.velocity, 0.0, 1.0)),
                track=n.track,
            )
        )
    if dropped:
        warnings.append(f"Đã bỏ {dropped} nốt không hợp lệ (cao độ ngoài 0..127 hoặc độ dài ≤ 0).")
    return out


def _split_melody(
    notes: list[RawNote], melody_track: str | None, warnings: list[str]
) -> tuple[list[RawNote], list[RawNote]]:
    tracks = {n.track for n in notes if n.track is not None}
    if melody_track is not None:
        if melody_track in tracks:
            return [n for n in notes if n.track == melody_track], [n for n in notes if n.track != melody_track]
        warnings.append(f"Không tìm thấy track melody '{melody_track}', tự đoán giai điệu.")
    if len(tracks) >= 2:
        means = {t: float(np.mean([n.midi for n in notes if n.track == t])) for t in tracks}
        guess = max(sorted(tracks), key=lambda t: means[t])
        warnings.append(f"Tự chọn track '{guess}' (cao độ trung bình cao nhất) làm giai điệu - cần kiểm tra.")
        return [n for n in notes if n.track == guess], [n for n in notes if n.track != guess]
    idx = set(skyline_indices(notes))
    if notes:
        warnings.append("Giai điệu được trích bằng thuật toán skyline (nốt cao nhất) - cần kiểm tra.")
    return [n for i, n in enumerate(notes) if i in idx], [n for i, n in enumerate(notes) if i not in idx]


def _infer_beats_per_bar(beats: list[float], downbeats: list[float]) -> tuple[int | None, float]:
    """(số phách/ô phổ biến nhất trong PLAUSIBLE_BEATS_PER_BAR, tỉ lệ ô nhịp có số phách khác giá trị đó).

    Chỉ nhận 2/3/4/6: chạy thật trên Kaggle (2026-09-14) downbeat của beat_this cho Nocturne Chopin dày gần gấp đôi,
    34 ô có 1 phách, 30 ô có 2 phách → trước đây ra nhịp 1/4.
    """
    if len(downbeats) < 2:
        return None, 0.0
    b = np.asarray(beats)
    counts = [int(np.sum((b >= d0 - 1e-3) & (b < d1 - 1e-3))) for d0, d1 in zip(downbeats[:-1], downbeats[1:])]
    counts = [c for c in counts if c > 0]
    plausible = [c for c in counts if c in PLAUSIBLE_BEATS_PER_BAR]
    if not plausible:
        return None, 1.0 if counts else 0.0
    best = Counter(plausible).most_common(1)[0][0]
    irregular = sum(1 for c in counts if c != best) / len(counts)
    return int(best), irregular


def _chords_from_labels(chords: Sequence[ChordEvent], warnings: list[str]) -> list[ChordEvent]:
    """Hợp âm do người dùng sửa: giữ thời điểm và nhãn, tính lại nốt thế bấm từ nhãn (editor chỉ đổi nhãn)."""
    out: list[ChordEvent] = []
    unknown: list[str] = []
    for c in sorted(chords, key=lambda c: c.start):
        try:
            symbol = parse_chord_label(c.label)
        except ValueError:
            symbol = None
            unknown.append(c.label)
        midi = voice_chord(symbol, low=48) if symbol is not None else []
        out.append(ChordEvent(start=round(float(c.start), 6), end=round(float(c.end), 6), label=c.label, midi=midi))
    if unknown:
        warnings.append(f"Không nhận ra nhãn hợp âm: {', '.join(sorted(set(unknown)))} - phần đệm bỏ qua các đoạn này.")
    return out


def _snap_to_beats(times: Sequence[float], beats: list[float]) -> tuple[list[float], float]:
    b = np.asarray(beats)
    snapped: list[float] = []
    max_dev = 0.0
    for t in times:
        i = int(np.argmin(np.abs(b - t)))
        max_dev = max(max_dev, abs(float(b[i]) - t))
        snapped.append(float(b[i]))
    return sorted(set(snapped)), max_dev


def _to_song_notes(prefix: str, notes: Sequence[RawNote], hands: Sequence[str | None], fingers: Sequence[int | None]) -> list[SongNote]:
    return [
        SongNote(id=f"{prefix}{i}", midi=n.midi, start=round(n.start, 6), duration=round(n.duration, 6),
                 velocity=round(n.velocity, 4), hand=h, finger=f)  # type: ignore[arg-type]
        for i, (n, h, f) in enumerate(zip(notes, hands, fingers))
    ]


def build_song_from_notes(
    notes: list[RawNote],
    *,
    song_id: str,
    title: str,
    source: SongSource,
    beats: list[float] | None = None,
    downbeats: list[float] | None = None,
    time_signature: tuple[int, int] | None = None,
    bpm: float | None = None,
    artist: str | None = None,
    melody_track: str | None = None,
    analysis: AnalysisInfo | None = None,
    chords: Sequence[ChordEvent] | None = None,
) -> Song:
    """Dựng Song: tracks (melody/accompaniment), chords, key, tay, ngón, 3 bản phối piano, guitar.

    `chords` (không rỗng) → dùng các hợp âm này thay vì tự nhận dạng (dùng khi tạo lại bản phối sau khi sửa hợp âm).

    Lưới beat:
      - `beats` (≥ 2 phần tử) → dùng trực tiếp (tempo thay đổi được tôn trọng);
      - không có `beats` nhưng có `bpm` → lưới đều từ 0 giây;
      - không có cả hai → ước lượng tempo từ inter-onset interval, ĐỘ TIN CẬY THẤP, thêm warning.
    """
    warnings: list[str] = []
    clean = _sanitize(notes, warnings)
    note_end = max((n.start + n.duration for n in clean), default=0.0)

    # ---- 1. Lưới beat ----
    beat_list: list[float] | None = None
    if beats is not None:
        uniq = sorted({float(x) for x in beats if np.isfinite(x) and x >= 0})
        if len(uniq) >= 2:
            beat_list = uniq
        else:
            warnings.append("Danh sách beat có < 2 phần tử - bỏ qua, dựng lưới beat khác.")
    first_original_beat: float | None = beat_list[0] if beat_list else None
    if beat_list is None:
        if bpm is not None and bpm > 0:
            beat_list = beats_from_bpm(float(bpm), max(note_end, 60.0 / float(bpm)))
        else:
            onsets = [n.start for n in clean]
            est_bpm, phase, conf = estimate_tempo_from_onsets(onsets)
            warnings.append(
                f"Không có beat/BPM: tempo ước lượng từ khoảng cách onset ≈ {est_bpm:.1f} BPM "
                f"(độ tin cậy thấp, chỉ số khớp {conf:.2f}) - cần kiểm tra và chỉnh BPM."
            )
            beat_list = beats_from_bpm(est_bpm, max(note_end, 60.0 / est_bpm), offset=phase)
        first_original_beat = beat_list[0]
    beat_list = extend_beats(beat_list, until=note_end)

    # ---- 2. Nhịp & downbeat ----
    downbeat_list: list[float] = []
    if downbeats:
        downbeat_list, dev = _snap_to_beats([float(d) for d in downbeats], beat_list)
        ibi = float(np.median(np.diff(beat_list)))
        if dev > 0.25 * ibi:
            warnings.append("Một số downbeat lệch xa lưới beat - đã snap về beat gần nhất.")
    given_ts: tuple[int, int] | None = None
    if time_signature is not None:
        cand = (int(time_signature[0]), int(time_signature[1]))
        if 1 <= cand[0] <= 64 and cand[1] in (1, 2, 4, 8, 16, 32, 64):
            given_ts = cand
        else:
            warnings.append(f"Số chỉ nhịp {cand[0]}/{cand[1]} không hợp lệ - bỏ qua, suy lại từ lưới beat.")
    if given_ts is not None:
        ts = given_ts
    else:
        inferred, irregular = _infer_beats_per_bar(beat_list, downbeat_list)
        if downbeat_list and (inferred is None or irregular > MAX_IRREGULAR_BAR_RATIO):
            warnings.append(
                f"Downbeat không đều ({irregular:.0%} ô nhịp lệch số phách) - bỏ downbeat, dựng lại từ lưới beat."
            )
            downbeat_list = []
        if inferred == 6 and len(beat_list) >= 6:
            # 6 phách của lưới mỗi ô. Ghi là (6, 4) như trước thì máy chủ và web hiểu là nhịp ghép 2 phách/ô và bản
            # nhạc dài gấp 3 (4 ô thật xuất ra 12 ô). Chuẩn hóa thành 6/8: lấy mỗi phách thứ 3, căn theo phách mạnh.
            ref = downbeat_list[0] if downbeat_list else (first_original_beat if first_original_beat is not None else beat_list[0])
            anchor = int(np.argmin(np.abs(np.asarray(beat_list) - ref)))
            beat_list = beat_list[anchor % 3 :: 3]
            if downbeat_list:
                downbeat_list, _ = _snap_to_beats(downbeat_list, beat_list)
            ts = (6, 8)
            warnings.append(
                "Nhận ra 6 phách mỗi ô nhịp - ghi là nhịp 6/8 (mỗi phách là nốt đen chấm dôi). Có thể là 6/4, cần kiểm tra."
            )
        elif inferred is not None:
            ts = (inferred, 4)  # mẫu số không suy được từ beat → giả định 4
        else:
            ts = DEFAULT_TIME_SIGNATURE
            if source == "audio":
                warnings.append("Không xác định được số chỉ nhịp - giả định 4/4.")
    if not downbeat_list:
        anchor = int(np.argmin(np.abs(np.asarray(beat_list) - (first_original_beat or 0.0))))
        bpb = grid_beats_per_bar(ts)
        downbeat_list = beat_list[anchor % bpb :: bpb]
        if beats is not None and source == "audio":
            warnings.append("Không có downbeat - giả định beat đầu tiên là phách mạnh.")

    # ---- 3. Tách melody / đệm ----
    melody_raw, accomp_raw = _split_melody(clean, melody_track, warnings)
    melody_q = dedupe_notes([replace(n, track=MELODY_TRACK_ID) for n in quantize_notes(melody_raw, beat_list, QUANTIZE_SUBDIVISIONS)])
    accomp_q = dedupe_notes([replace(n, track=ACCOMPANIMENT_TRACK_ID) for n in quantize_notes(accomp_raw, beat_list, QUANTIZE_SUBDIVISIONS)])
    all_q = melody_q + accomp_q
    duration_sec = max((n.start + n.duration for n in all_q), default=note_end)
    beat_list = extend_beats(beat_list, until=duration_sec)
    if not all_q:
        warnings.append("Không có nốt nào sau khi xử lý.")

    # ---- 4. Giọng & hợp âm ----
    key_est = estimate_key_from_notes(all_q)
    chord_events: list[ChordEvent] = []
    if chords:
        chord_events = _chords_from_labels(chords, warnings)
    elif all_q:
        segments = recognize_chords(all_q, beat_list, end_time=duration_sec, beats_per_bar=grid_beats_per_bar(ts), downbeats=downbeat_list)
        for seg in segments:
            midi = voice_chord(seg.symbol, low=48) if seg.symbol is not None else []
            chord_events.append(ChordEvent(start=round(seg.start, 6), end=round(seg.end, 6), label=seg.label, midi=midi))

    # ---- 5. Tay & ngón (theo track GỐC nếu có ≥ 2 track) ----
    # Hand assignment dùng track gốc: map lại track gốc cho các nốt đã lượng tử hóa.
    original_tracks = {n.track for n in clean if n.track is not None}
    if len(original_tracks) >= 2:
        hand_input = [replace(n, track=t) for n, t in zip(all_q, _original_track_lookup(melody_q, accomp_q, melody_raw, accomp_raw))]
        hands = assign_hands(hand_input, melody_track=melody_track if melody_track in original_tracks else None)
    else:
        hands = assign_hands([replace(n, track=None) for n in all_q])
    fingers: list[int | None] = [None] * len(all_q)
    for hand in ("left", "right"):
        idx = [i for i, h in enumerate(hands) if h == hand]
        for i, f in zip(idx, suggest_fingering([all_q[i] for i in idx], hand)):  # type: ignore[arg-type]
            fingers[i] = f
    m_n = len(melody_q)

    tracks: list[SongTrack] = []
    if melody_q:
        tracks.append(SongTrack(id=MELODY_TRACK_ID, name="Giai điệu", role="melody",
                                notes=_to_song_notes("m", melody_q, hands[:m_n], fingers[:m_n])))
    if accomp_q:
        tracks.append(SongTrack(id=ACCOMPANIMENT_TRACK_ID, name="Đệm", role="accompaniment",
                                notes=_to_song_notes("a", accomp_q, hands[m_n:], fingers[m_n:])))

    # ---- 6. Bản phối ----
    piano: dict[str, PianoArrangement] = {}
    melody_source = melody_q if melody_q else accomp_q
    for difficulty, prefix in (("easy", "e"), ("normal", "n"), ("hard", "h")):
        arranged = arrange_piano(melody_source, chord_events, beat_list, downbeat_list, ts, difficulty,  # type: ignore[arg-type]
                                 end_time=duration_sec)
        piano[difficulty] = PianoArrangement(
            difficulty=difficulty,  # type: ignore[arg-type]
            notes=[
                SongNote(id=f"{prefix}{i}", midi=a.midi, start=round(a.start, 6), duration=round(a.duration, 6),
                         velocity=round(a.velocity, 4), hand=a.hand, finger=a.finger)  # type: ignore[arg-type]
                for i, a in enumerate(arranged)
            ],
        )
    guitar = guitar_events([c for c in chord_events if c.label != NO_CHORD], ts)

    # ---- 7. Meta & analysis ----
    rep_bpm = median_bpm(beat_list) or (float(bpm) if bpm else 120.0)
    if analysis is not None:
        analysis_out: AnalysisInfo | None = AnalysisInfo(
            pipelineVersion=analysis.pipelineVersion,
            models=dict(analysis.models),
            warnings=list(analysis.warnings) + warnings,
            edited=analysis.edited,
        )
    elif warnings:
        analysis_out = AnalysisInfo(pipelineVersion=PIPELINE_VERSION, models={}, warnings=warnings)
    else:
        analysis_out = None

    song = Song(
        id=song_id,
        meta=SongMeta(
            title=title,
            artist=artist,
            source=source,
            durationSec=round(float(duration_sec), 6),
            bpm=round(float(rep_bpm), 3),
            timeSignature=ts,
            key=key_est.label if key_est else None,
        ),
        beats=[round(b, 6) for b in beat_list],
        downbeats=[round(d, 6) for d in downbeat_list],
        tracks=tracks,
        chords=chord_events,
        arrangements=Arrangements(piano=piano, guitar=guitar),  # type: ignore[arg-type]
        analysis=analysis_out,
    )
    # Validate lại toàn bộ (bắt lỗi ràng buộc pydantic ở mọi tầng)
    return Song.model_validate(song.model_dump())


def _original_track_lookup(
    melody_q: Sequence[RawNote], accomp_q: Sequence[RawNote], melody_raw: Sequence[RawNote], accomp_raw: Sequence[RawNote]
) -> list[str | None]:
    """Tìm track gốc cho từng nốt đã lượng tử hóa (khớp theo cao độ + onset gần nhất trong nhóm gốc)."""
    out: list[str | None] = []
    for q_group, raw_group in ((melody_q, melody_raw), (accomp_q, accomp_raw)):
        by_pitch: dict[int, list[RawNote]] = {}
        for r in raw_group:
            by_pitch.setdefault(r.midi, []).append(r)
        for q in q_group:
            cands = by_pitch.get(q.midi, [])
            out.append(min(cands, key=lambda r: abs(r.start - q.start)).track if cands else None)
    return out

"""Metric chuẩn MIR cho song.json dự đoán so với ground-truth.

API mir_eval 0.8.2 đã kiểm tra bằng `inspect.signature` trong venv:
  - mir_eval.beat.trim_beats(beats, min_beat_time=5.0), mir_eval.beat.f_measure(reference_beats, estimated_beats, f_measure_threshold=0.07)
  - mir_eval.melody.evaluate(ref_time, ref_freq, est_time, est_freq, ...) → keys "Raw Pitch Accuracy",
    "Raw Chroma Accuracy", "Overall Accuracy", "Voicing Recall", "Voicing False Alarm"
  - mir_eval.chord.evaluate(ref_intervals, ref_labels, est_intervals, est_labels) → keys gồm "mirex", "majmin", "sevenths"...
    (weighted overlap theo độ dài)
  - mir_eval.io.load_labeled_intervals(filename) cho file .lab
  - mir_eval.transcription.precision_recall_f1_overlap(ref_intervals, ref_pitches, est_intervals, est_pitches,
    onset_tolerance=0.05, pitch_tolerance=50.0, offset_ratio=0.2, ...) - pitch tính bằng Hz
KHÔNG có số liệu kết quả nào được ghi sẵn ở đây: chạy script trên bộ test thật để lấy số.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

import numpy as np

from ..schema import Song
from ..theory.chords import NO_CHORD, parse_chord_label

_HARTE_QUALITY = {"maj": "maj", "min": "min", "7": "7", "maj7": "maj7", "m7": "min7"}
# quãng của bass so với chủ âm → ký hiệu degree Harte
_DEGREE = {0: "1", 3: "b3", 4: "3", 7: "5", 10: "b7", 11: "7"}


@dataclass
class NoteSpan:
    midi: int
    start: float
    end: float


def chord_label_to_harte(label: str) -> str:
    """"C"→"C:maj", "Am"→"A:min", "G7"→"G:7", "Cmaj7"→"C:maj7", "Dm7"→"D:min7", "C/E"→"C:maj/3", "N"→"N"."""
    sym = parse_chord_label(label)
    if sym is None:
        return NO_CHORD
    root = label.split("/")[0]
    for suffix in ("maj7", "m7", "7", "m"):
        if root.endswith(suffix) and len(root) > len(suffix):
            root = root[: -len(suffix)]
            break
    out = f"{root}:{_HARTE_QUALITY[sym.quality]}"
    if sym.bass_pc is not None and sym.bass_pc != sym.root_pc:
        deg = _DEGREE.get((sym.bass_pc - sym.root_pc) % 12)
        if deg:
            out += f"/{deg}"
    return out


def notes_to_f0(notes: Sequence[NoteSpan], hop: float = 0.01, duration: float | None = None) -> tuple[np.ndarray, np.ndarray]:
    """Nốt → chuỗi f0 (Hz) đều `hop` giây; 0 = không có tiếng. Nhiều nốt cùng lúc → lấy nốt cao nhất."""
    end = duration if duration is not None else max((n.end for n in notes), default=0.0)
    times = np.arange(0.0, end + hop, hop)
    midi = np.full(times.shape, -1.0)
    for n in notes:
        mask = (times >= n.start) & (times < n.end)
        midi[mask] = np.maximum(midi[mask], n.midi)
    freq = np.where(midi >= 0, 440.0 * 2.0 ** ((midi - 69.0) / 12.0), 0.0)
    return times, freq


def eval_beats(reference_beats: Sequence[float], estimated_beats: Sequence[float], *, trim: bool = True) -> dict[str, float]:
    import mir_eval

    ref = np.asarray(sorted(reference_beats), dtype=float)
    est = np.asarray(sorted(estimated_beats), dtype=float)
    if trim:  # mặc định mir_eval bỏ 5 giây đầu (quy ước MIREX)
        ref, est = mir_eval.beat.trim_beats(ref), mir_eval.beat.trim_beats(est)
    return {"beat_f_measure": float(mir_eval.beat.f_measure(ref, est))}


def eval_melody(ref_notes: Sequence[NoteSpan], est_notes: Sequence[NoteSpan], hop: float = 0.01) -> dict[str, float]:
    import mir_eval

    duration = max([n.end for n in ref_notes] + [n.end for n in est_notes] + [0.0])
    rt, rf = notes_to_f0(ref_notes, hop, duration)
    et, ef = notes_to_f0(est_notes, hop, duration)
    scores = mir_eval.melody.evaluate(rt, rf, et, ef)
    return {
        "melody_raw_pitch_accuracy": float(scores["Raw Pitch Accuracy"]),
        "melody_raw_chroma_accuracy": float(scores["Raw Chroma Accuracy"]),
        "melody_overall_accuracy": float(scores["Overall Accuracy"]),
        "melody_voicing_recall": float(scores["Voicing Recall"]),
        "melody_voicing_false_alarm": float(scores["Voicing False Alarm"]),
    }


def eval_chords(
    ref_intervals: np.ndarray, ref_labels: Sequence[str], est_intervals: np.ndarray, est_labels_harte: Sequence[str]
) -> dict[str, float]:
    import mir_eval

    scores = mir_eval.chord.evaluate(np.asarray(ref_intervals), list(ref_labels), np.asarray(est_intervals), list(est_labels_harte))
    return {f"chord_{k}": float(v) for k, v in scores.items()}


def eval_transcription(ref_notes: Sequence[NoteSpan], est_notes: Sequence[NoteSpan], *, onset_only: bool = True) -> dict[str, float]:
    """Note F1. onset_only=True → bỏ qua offset (offset_ratio=None), chuẩn "note onset F1"."""
    import mir_eval

    def arr(ns: Sequence[NoteSpan]) -> tuple[np.ndarray, np.ndarray]:
        if not ns:
            return np.zeros((0, 2)), np.zeros(0)
        iv = np.array([[n.start, max(n.end, n.start + 1e-3)] for n in ns])
        hz = np.array([440.0 * 2.0 ** ((n.midi - 69) / 12.0) for n in ns])
        return iv, hz

    ri, rp = arr(ref_notes)
    ei, ep = arr(est_notes)
    p, r, f, _ = mir_eval.transcription.precision_recall_f1_overlap(
        ri, rp, ei, ep, offset_ratio=None if onset_only else 0.2
    )
    prefix = "note_onset" if onset_only else "note_onset_offset"
    return {f"{prefix}_precision": float(p), f"{prefix}_recall": float(r), f"{prefix}_f1": float(f)}


def load_midi_notes(path: str | Path, track: str | int | None = None) -> list[NoteSpan]:
    """Đọc nốt từ MIDI ground-truth; `track` = tên hoặc chỉ số instrument, None = mọi instrument (bỏ trống)."""
    import pretty_midi

    pm = pretty_midi.PrettyMIDI(str(path))
    insts = [i for i in pm.instruments if not i.is_drum]
    if isinstance(track, int):
        insts = [insts[track]]
    elif isinstance(track, str):
        insts = [i for i in insts if i.name == track]
        if not insts:
            raise ValueError(f"Không có instrument tên {track!r} trong {path}")
    return sorted((NoteSpan(n.pitch, n.start, n.end) for i in insts for n in i.notes), key=lambda n: (n.start, n.midi))


def load_beat_file(path: str | Path) -> list[float]:
    """File beat dạng text: mỗi dòng một thời điểm (giây) ở cột đầu; dòng '#' bị bỏ qua."""
    out: list[float] = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            out.append(float(line.split()[0]))
    return out


def song_notes(song: Song, role: str | None) -> list[NoteSpan]:
    tracks = [t for t in song.tracks if role is None or t.role == role]
    return sorted((NoteSpan(n.midi, n.start, n.start + n.duration) for t in tracks for n in t.notes), key=lambda n: (n.start, n.midi))


def evaluate_song(
    song_json: str | Path,
    *,
    ref_midi: str | Path | None = None,
    ref_melody_track: str | int | None = None,
    ref_lab: str | Path | None = None,
    ref_beats: str | Path | None = None,
) -> dict[str, Any]:
    """Tính mọi metric có đủ ground-truth. Metric thiếu dữ liệu sẽ không xuất hiện trong kết quả."""
    import mir_eval

    song = Song.model_validate(json.loads(Path(song_json).read_text(encoding="utf-8")))
    result: dict[str, Any] = {"songId": song.id}
    if ref_beats is not None:
        result.update(eval_beats(load_beat_file(ref_beats), song.beats))
    if ref_midi is not None:
        if ref_melody_track is not None:
            result.update(eval_melody(load_midi_notes(ref_midi, ref_melody_track), song_notes(song, "melody")))
        # Transcription: toàn bộ nốt ground-truth vs toàn bộ nốt dự đoán (melody + đệm)
        result.update(eval_transcription(load_midi_notes(ref_midi), song_notes(song, None)))
    if ref_lab is not None:
        ref_iv, ref_labels = mir_eval.io.load_labeled_intervals(str(ref_lab))
        if song.chords:
            est_iv = np.array([[c.start, c.end] for c in song.chords])
            est_labels = [chord_label_to_harte(c.label) for c in song.chords]
            result.update(eval_chords(ref_iv, ref_labels, est_iv, est_labels))
    return result

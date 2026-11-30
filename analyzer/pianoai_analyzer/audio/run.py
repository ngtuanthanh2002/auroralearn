"""Điều phối pipeline audio: decode → Demucs → beat → melody → phần đệm → build_song → xuất file.

Ghi ra `out_dir`: song.json, song.mid, song.musicxml, analysis_log.json.
Đo thời gian từng bước (giây, đồng hồ tường) và gom warnings.
"""

from __future__ import annotations

import json
import platform
import shutil
import time
import uuid
from contextlib import contextmanager
from importlib import metadata
from pathlib import Path
from typing import Any, Iterator

from .. import PIPELINE_VERSION
from ..export import write_midi, write_musicxml, write_song_json
from ..schema import AnalysisInfo
from ..theory.pipeline import build_song_from_notes
from .beats import track_beats
from .decode import ffmpeg_decode, probe_duration
from .melody import MIN_MELODY_NOTES, VOCAL_RMS_RATIO_THRESHOLD, crepe_melody, polyphonic_melody, vocal_presence
from .separate import mix_stems, separate_stems
from .transcribe import transcribe_basic_pitch

_PACKAGES = ("demucs", "beat-this", "torchcrepe", "basic-pitch", "onnxruntime", "librosa", "torch", "torchaudio",
             "numpy", "pretty_midi", "music21", "pydantic")


def _versions() -> dict[str, str]:
    out: dict[str, str] = {}
    for p in _PACKAGES:
        try:
            out[p] = metadata.version(p)
        except metadata.PackageNotFoundError:
            out[p] = "not-installed"
    return out


class _Timer:
    def __init__(self) -> None:
        self.timings: dict[str, float] = {}

    @contextmanager
    def step(self, name: str) -> Iterator[None]:
        t0 = time.perf_counter()
        print(f"[analyzer] >> {name}", flush=True)
        try:
            yield
        finally:
            self.timings[name] = round(time.perf_counter() - t0, 3)
            print(f"[analyzer] OK {name} ({self.timings[name]} s)", flush=True)


def analyze_audio(
    input_path: str | Path,
    out_dir: str | Path,
    *,
    title: str,
    artist: str | None = None,
    device: str = "cuda",
    song_id: str | None = None,
    keep_intermediate: bool = False,
) -> dict[str, Any]:
    out = Path(out_dir)
    work = out / "_work"
    work.mkdir(parents=True, exist_ok=True)
    timer = _Timer()
    warnings: list[str] = []
    models: dict[str, str] = {}
    t_total = time.perf_counter()

    with timer.step("decode"):
        mix = ffmpeg_decode(input_path, work / "mix_44100.wav", sample_rate=44100, channels=2)
        duration = probe_duration(input_path)

    with timer.step("separate"):
        stems = separate_stems(mix, work / "stems", device=device)
        models["separation"] = f"demucs {_versions()['demucs']} ({stems.model})"

    with timer.step("beats"):
        beat_res = track_beats(mix, device=device)
        warnings.extend(beat_res.warnings)
        models["beats"] = beat_res.method

    with timer.step("melody"):
        ratio = vocal_presence(stems.paths["vocals"], mix)
        melody_notes = []
        if ratio >= VOCAL_RMS_RATIO_THRESHOLD:
            melody_notes = crepe_melody(stems.paths["vocals"], work_dir=work, device=device)
            models["melody"] = f"torchcrepe {_versions()['torchcrepe']} (full, viterbi) on vocals"
            if len(melody_notes) < MIN_MELODY_NOTES:
                warnings.append(f"Giọng hát cho quá ít nốt ({len(melody_notes)}) - lấy giai điệu từ stem other.")
                melody_notes = []
        else:
            warnings.append(f"Không phát hiện giọng hát rõ (RMS vocals/mix = {ratio:.3f}) - giai điệu lấy từ stem other (skyline).")
        if not melody_notes:
            melody_notes = polyphonic_melody(stems.paths["other"])
            models["melody"] = f"basic-pitch {_versions()['basic-pitch']} ONNX on other + skyline"

    with timer.step("accompaniment"):
        accomp_wav = mix_stems([stems.paths["other"], stems.paths["bass"]], work / "other_bass.wav")
        accomp_notes = transcribe_basic_pitch(accomp_wav, track="accompaniment")
        models["transcription"] = f"basic-pitch {_versions()['basic-pitch']} ONNX on other+bass"

    with timer.step("build_song"):
        song = build_song_from_notes(
            melody_notes + accomp_notes,
            song_id=song_id or uuid.uuid4().hex,
            title=title,
            source="audio",
            beats=beat_res.beats or None,
            downbeats=beat_res.downbeats or None,
            artist=artist,
            melody_track="melody",
            analysis=AnalysisInfo(pipelineVersion=PIPELINE_VERSION, models=models, warnings=warnings),
        )

    with timer.step("export"):
        write_song_json(song, out / "song.json")
        write_midi(song, out / "song.mid")
        write_musicxml(song, out / "song.musicxml", difficulty="normal")

    if not keep_intermediate:
        shutil.rmtree(work, ignore_errors=True)

    log: dict[str, Any] = {
        "pipelineVersion": PIPELINE_VERSION,
        "songId": song.id,
        "input": str(input_path),
        "inputDurationSec": duration,
        "device": device,
        "timings": {**timer.timings, "total": round(time.perf_counter() - t_total, 3)},
        "warnings": song.analysis.warnings if song.analysis else [],
        "models": models,
        "vocalRmsRatio": round(ratio, 4),
        "counts": {"melodyNotes": len(melody_notes), "accompanimentNotes": len(accomp_notes),
                   "beats": len(song.beats), "chords": len(song.chords)},
        "packages": _versions(),
        "python": platform.python_version(),
    }
    (out / "analysis_log.json").write_text(json.dumps(log, ensure_ascii=False, indent=2), encoding="utf-8")
    return log

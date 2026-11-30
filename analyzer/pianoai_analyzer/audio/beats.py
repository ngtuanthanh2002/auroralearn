"""Beat + downbeat: beat_this (CPJKU, MIT), fallback librosa.

API đã đọc từ source wheel beat_this 1.1.0 (`beat_this/inference.py`):
  Audio2Beats(checkpoint_path="final0", device="cpu", float16=False, dbn=False)
  Audio2Beats.__call__(signal, sr) -> (beats, downbeats)  - mảng numpy thời điểm giây (Postprocessor)
  signal 1D hoặc 2D (samples, channels) - tự mean về mono, tự resample về 22050 bằng soxr.
  Checkpoint "final0" tải qua torch.hub từ cloud.cp.jku.at → cần internet.
  dbn=True cần madmom (đã LOẠI) → luôn dbn=False.
Không dùng File2Beats vì `load_audio` thử torchaudio.load trước (torchaudio mới có thể đòi torchcodec
[CẦN VERIFY trên Kaggle]) - ta tự đọc WAV bằng scipy rồi gọi Audio2Beats.

Fallback librosa 1.0.0 (đọc từ wheel, `librosa/beat.py`): beat_track(*, y, sr, ..., units="time")
→ (tempo, beats) - mọi tham số là keyword-only. Không có downbeat.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .decode import read_wav


@dataclass
class BeatResult:
    beats: list[float]
    downbeats: list[float]
    method: str
    warnings: list[str] = field(default_factory=list)


def _beat_this(mix_wav: str | Path, device: str, checkpoint: str) -> tuple[list[float], list[float]]:
    from beat_this.inference import Audio2Beats

    signal, sr = read_wav(mix_wav)
    tracker = Audio2Beats(checkpoint_path=checkpoint, device=device, float16=False, dbn=False)
    beats, downbeats = tracker(signal, sr)
    return [float(x) for x in np.asarray(beats).ravel()], [float(x) for x in np.asarray(downbeats).ravel()]


def _librosa(mix_wav: str | Path) -> list[float]:
    import librosa

    y, sr = librosa.load(str(mix_wav), sr=22050, mono=True)
    _, beats = librosa.beat.beat_track(y=y, sr=sr, units="time")
    return [float(x) for x in np.asarray(beats).ravel()]


def track_beats(mix_wav: str | Path, *, device: str = "cuda", checkpoint: str = "final0") -> BeatResult:
    warnings: list[str] = []
    try:
        beats, downbeats = _beat_this(mix_wav, device, checkpoint)
        if len(beats) >= 2:
            return BeatResult(beats, downbeats, f"beat_this 1.1.0 ({checkpoint}, dbn=False)", warnings)
        warnings.append("beat_this trả về < 2 beat - chuyển sang librosa.")
    except Exception as exc:  # noqa: BLE001 - muốn fallback với mọi lỗi
        warnings.append(f"beat_this lỗi ({type(exc).__name__}: {exc}) - chuyển sang librosa.")
    try:
        beats = _librosa(mix_wav)
        warnings.append("Beat từ librosa (kém chính xác hơn, không có downbeat) - nên kiểm tra lại BPM/nhịp.")
        return BeatResult(beats if len(beats) >= 2 else [], [], "librosa.beat.beat_track", warnings)
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"librosa beat_track lỗi ({type(exc).__name__}: {exc}) - sẽ ước lượng tempo từ onset.")
        return BeatResult([], [], "none", warnings)

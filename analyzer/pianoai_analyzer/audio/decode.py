"""Giải mã audio bằng ffmpeg → WAV PCM 16-bit theo sample rate từng model yêu cầu.

Sample rate đã kiểm tra từ source:
  - Demucs htdemucs: `HTDemucs(samplerate=44100)` (demucs 4.1.0, htdemucs.py); `demucs.api.Separator`
    tự resample bằng `convert_audio` nếu sr khác `model.samplerate`.
  - beat_this 1.1.0: `Audio2Frames.signal2spect` tự resample về 22050 Hz bằng soxr, stereo → mono (mean).
  - torchcrepe 0.0.24: `SAMPLE_RATE = 16000` (core.py); predict nhận sample_rate bất kỳ nhưng mô hình chạy 16 kHz.
  - basic-pitch 0.4.0: `AUDIO_SAMPLE_RATE = 22050`; `get_audio_input` gọi `librosa.load(path, sr=22050, mono=True)`.
Đọc/ghi WAV bằng scipy.io.wavfile (không phụ thuộc soundfile/torchaudio).
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import numpy as np

SAMPLE_RATES: dict[str, int] = {
    "demucs_htdemucs": 44100,
    "beat_this": 22050,
    "torchcrepe": 16000,
    "basic_pitch": 22050,
}


def ffmpeg_decode(input_path: str | Path, out_path: str | Path, *, sample_rate: int, channels: int) -> Path:
    if shutil.which("ffmpeg") is None:
        raise RuntimeError("Không tìm thấy ffmpeg trong PATH")
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(input_path), "-vn", "-ac", str(channels), "-ar", str(sample_rate),
        "-c:a", "pcm_s16le", str(out),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg lỗi ({proc.returncode}): {proc.stderr.strip()[-2000:]}")
    return out


def probe_duration(path: str | Path) -> float | None:
    if shutil.which("ffprobe") is None:
        return None
    proc = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        capture_output=True, text=True,
    )
    try:
        return float(proc.stdout.strip())
    except ValueError:
        return None


def read_wav(path: str | Path) -> tuple[np.ndarray, int]:
    """Trả về (float32 [-1, 1], shape (samples,) hoặc (samples, channels), sample_rate)."""
    from scipy.io import wavfile

    sr, data = wavfile.read(str(path))
    if data.dtype == np.int16:
        x = data.astype(np.float32) / 32768.0
    elif data.dtype == np.int32:
        x = data.astype(np.float32) / 2147483648.0
    elif data.dtype == np.uint8:
        x = (data.astype(np.float32) - 128.0) / 128.0
    else:
        x = data.astype(np.float32)
    return x, int(sr)


def write_wav(path: str | Path, data: np.ndarray, sample_rate: int) -> Path:
    """Ghi PCM 16-bit. `data` shape (samples,) hoặc (samples, channels), float [-1, 1]."""
    from scipy.io import wavfile

    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    peak = float(np.max(np.abs(data))) if data.size else 0.0
    if peak > 1.0:
        data = data / peak  # chống clip
    wavfile.write(str(p), int(sample_rate), (np.clip(data, -1.0, 1.0) * 32767.0).astype(np.int16))
    return p


def rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(np.square(x, dtype=np.float64)))) if x.size else 0.0

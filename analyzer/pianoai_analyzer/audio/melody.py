"""Giai điệu từ audio.

- Có giọng hát (năng lượng stem vocals đủ lớn): torchcrepe trên stem vocals → f0 + periodicity →
  `theory.melody.segment_f0_to_notes`.
- Không có giọng hát: basic-pitch (ONNX) trên stem other → skyline.

API torchcrepe 0.0.24 đã đọc (core.py, filter.py, threshold.py, README):
  predict(audio[1, time], sample_rate, hop_length=None, fmin=50., fmax=MAX_FMAX, model='full',
          decoder=torchcrepe.decode.viterbi, return_harmonicity=False, return_periodicity=False,
          batch_size=None, device='cpu', pad=True) -> pitch[1, frames] (, periodicity)
  filter.median(signals, win_length), filter.mean(signals, win_length=9) - xử lý NaN
  threshold.At(value)(pitch, periodicity); threshold.Silence(value=-60)(periodicity, audio, sample_rate, hop_length, pad)
  SAMPLE_RATE = 16000.
Các ngưỡng (0.21 lấy từ ví dụ README torchcrepe; tỉ lệ RMS vocals 0.1; fmin/fmax) là giá trị khởi điểm, cần tinh chỉnh.
"""

from __future__ import annotations

from pathlib import Path

from ..theory.melody import drop_low_outliers, segment_f0_to_notes, skyline_melody
from ..theory.notes import RawNote
from .decode import ffmpeg_decode, read_wav, rms
from .transcribe import transcribe_basic_pitch

VOCAL_RMS_RATIO_THRESHOLD = 0.1  # RMS(vocals)/RMS(mix) - giá trị khởi điểm, cần tinh chỉnh
MIN_MELODY_NOTES = 8  # ít hơn → coi như không tách được giai điệu từ giọng hát (khởi điểm)
PERIODICITY_THRESHOLD = 0.21  # theo ví dụ README torchcrepe - khởi điểm
FMIN_HZ = 65.0  # ~C2
FMAX_HZ = 1100.0  # ~C#6


def vocal_presence(vocals_wav: str | Path, mix_wav: str | Path) -> float:
    v, _ = read_wav(vocals_wav)
    m, _ = read_wav(mix_wav)
    mix_rms = rms(m)
    return rms(v) / mix_rms if mix_rms > 0 else 0.0


def crepe_melody(
    vocals_wav: str | Path, *, work_dir: str | Path, device: str = "cuda", model: str = "full", hop_sec: float = 0.01
) -> list[RawNote]:
    import torch
    import torchcrepe

    sr = int(torchcrepe.SAMPLE_RATE)
    path16 = ffmpeg_decode(vocals_wav, Path(work_dir) / "vocals_16k.wav", sample_rate=sr, channels=1)
    audio_np, sr_read = read_wav(path16)
    audio = torch.from_numpy(audio_np.reshape(1, -1).copy()).float()
    hop = int(round(sr_read * hop_sec))
    pitch, periodicity = torchcrepe.predict(
        audio, sr_read, hop, FMIN_HZ, FMAX_HZ, model,
        decoder=torchcrepe.decode.viterbi, batch_size=2048, device=device, return_periodicity=True,
    )
    periodicity = torchcrepe.filter.median(periodicity, 3)
    periodicity = torchcrepe.threshold.Silence(-60.0)(periodicity, audio, sr_read, hop)
    pitch = torchcrepe.threshold.At(PERIODICITY_THRESHOLD)(pitch, periodicity)
    pitch = torchcrepe.filter.mean(pitch, 3)
    f0 = pitch[0].detach().cpu().numpy()
    conf = periodicity[0].detach().cpu().numpy()
    return segment_f0_to_notes(f0, hop / sr_read, confidence=conf, confidence_threshold=PERIODICITY_THRESHOLD, track="melody")


def polyphonic_melody(other_wav: str | Path) -> list[RawNote]:
    notes = transcribe_basic_pitch(other_wav, track="melody")
    return drop_low_outliers(skyline_melody(notes))

"""Tách nguồn bằng Demucs (htdemucs: drums / bass / other / vocals).

API đã đọc từ source wheel demucs 4.1.0 (`demucs/api.py`):
  Separator(model="htdemucs", repo=None, device=..., shifts=1, overlap=0.25, split=True, segment=None,
            jobs=0, progress=False, callback=None, callback_arg=None)
  Separator.separate_tensor(wav: Tensor[channels, samples], sr: Optional[int]) -> (wav, dict[stem, Tensor])
    → nếu sr khác model.samplerate thì convert_audio (resample + đổi số kênh).
  Thuộc tính: samplerate, audio_channels, model.
Không dùng `separate_audio_file` vì nó đọc file bằng sphn/ffmpeg - ta tự đọc WAV đã giải mã.
Trọng số model tải từ HuggingFace hub/AWS lần đầu → kernel cần enable_internet.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .decode import read_wav, write_wav


@dataclass
class StemResult:
    paths: dict[str, Path]
    samplerate: int
    model: str


def separate_stems(
    mix_wav: str | Path, out_dir: str | Path, *, device: str = "cuda", model_name: str = "htdemucs", shifts: int = 1
) -> StemResult:
    import torch
    from demucs.api import Separator

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    sep = Separator(model=model_name, device=device, shifts=shifts, progress=False)
    data, sr = read_wav(mix_wav)
    if data.ndim == 1:
        data = data[:, None]
    wav = torch.from_numpy(np.ascontiguousarray(data.T)).float()  # (channels, samples)
    ch = sep.audio_channels
    if wav.shape[0] != ch:
        wav = wav.mean(0, keepdim=True).repeat(ch, 1) if ch > 1 else wav.mean(0, keepdim=True)
    _, stems = sep.separate_tensor(wav, sr)
    paths: dict[str, Path] = {}
    for name, tensor in stems.items():
        paths[name] = write_wav(out / f"{name}.wav", tensor.detach().cpu().numpy().T, sep.samplerate)
    samplerate = int(sep.samplerate)
    del sep, stems, wav
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    return StemResult(paths=paths, samplerate=samplerate, model=model_name)


def mix_stems(paths: list[Path], out_path: str | Path) -> Path:
    """Cộng các stem (cùng sample rate, cùng độ dài) thành một file - ví dụ other + bass cho phần đệm."""
    arrays = []
    sr = None
    for p in paths:
        x, s = read_wav(p)
        sr = s if sr is None else sr
        if s != sr:
            raise ValueError("Các stem phải cùng sample rate")
        arrays.append(x)
    n = min(a.shape[0] for a in arrays)
    total = np.sum([a[:n] for a in arrays], axis=0)
    return write_wav(out_path, total, int(sr))  # type: ignore[arg-type]

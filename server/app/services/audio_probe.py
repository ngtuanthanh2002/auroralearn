"""Đo thời lượng audio bằng ffprobe có sẵn trên máy (không cần thư viện Python nặng).

Lệnh đã chạy thử trên máy dev (ffprobe 9.0.1) với file sine 3.5 s -> in ra `3.500000`:
    ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 <file>
"""

from __future__ import annotations

import math
import subprocess
from pathlib import Path


class AudioProbeError(Exception):
    pass


def probe_duration(path: Path, ffprobe: str = "ffprobe", timeout: float = 60.0) -> float:
    args = [
        ffprobe,
        "-v",
        "error",
        # Chỉ cho đọc file cục bộ. ffprobe 7.1.5 (container production) và 9.0.1 đã tự từ chối playlist HLS giả dạng .mp3
        # (thử 2026-09-21), whitelist là lớp phòng thủ thêm để file tải lên không bao giờ mở được URL mạng.
        "-protocol_whitelist",
        "file",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(path),
    ]
    try:
        cp = subprocess.run(args, capture_output=True, text=True, timeout=timeout, check=False)
    except FileNotFoundError as e:
        raise AudioProbeError("Không tìm thấy ffprobe trên máy chủ") from e
    except subprocess.TimeoutExpired as e:
        raise AudioProbeError("ffprobe chạy quá thời gian cho phép") from e
    if cp.returncode != 0:
        # Không trả đường dẫn trong container cho người dùng.
        detail = cp.stderr.replace(str(path), path.name).strip()[:300]
        raise AudioProbeError(f"ffprobe không đọc được file: {detail}")
    lines = [ln.strip() for ln in cp.stdout.splitlines() if ln.strip()]
    try:
        value = float(lines[0])
    except (IndexError, ValueError) as e:
        raise AudioProbeError(f"Không đọc được thời lượng từ ffprobe: {cp.stdout[:200]!r}") from e
    if not math.isfinite(value) or value <= 0:
        raise AudioProbeError("Thời lượng audio không hợp lệ")
    return value

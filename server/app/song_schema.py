"""Cầu nối tới định dạng Song dùng chung trong `analyzer/pianoai_analyzer/schema.py`.

Server KHÔNG định nghĩa lại Song: thêm thư mục `analyzer/` vào sys.path (hoặc dùng bản đã
`pip install -e ../analyzer`) rồi import. `schema.py` chỉ phụ thuộc pydantic nên import nhẹ.
Đường dẫn analyzer đọc từ biến môi trường `ANALYZER_PATH` (mặc định: <repo>/analyzer).
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

REPO_DIR = Path(__file__).resolve().parents[2]
ANALYZER_PATH = Path(os.environ.get("ANALYZER_PATH") or (REPO_DIR / "analyzer")).resolve()

if ANALYZER_PATH.is_dir() and str(ANALYZER_PATH) not in sys.path:
    sys.path.insert(0, str(ANALYZER_PATH))

from pianoai_analyzer.schema import (  # noqa: E402
    AnalysisInfo,
    Difficulty,
    Hand,
    Song,
    SongMeta,
    SongNote,
    SongTrack,
)

__all__ = ["AnalysisInfo", "Difficulty", "Hand", "Song", "SongMeta", "SongNote", "SongTrack", "ANALYZER_PATH"]

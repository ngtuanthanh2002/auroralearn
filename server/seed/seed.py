"""Seed dữ liệu: tạo admin từ ADMIN_EMAIL/ADMIN_PASSWORD và import các file nhạc trong server/seed/.

Chạy trong thư mục server/:  `.venv\\Scripts\\python -m seed.seed`
Bài demo được import với source="demo" và để public. Bỏ qua file đã import (trùng tiêu đề của admin).
Cần analyzer (pianoai_analyzer.theory.pipeline) để dựng Song; nếu chưa có thì chỉ tạo admin.
"""

from __future__ import annotations

import sys
from pathlib import Path

from sqlmodel import Session, select

from app.config import get_settings
from app.db import init_db, make_engine
from app.main import ensure_admin
from app.models import SongRecord, User, new_id
from app.services import analyzer_bridge
from app.services.importer import MIDI_EXTS, MUSICXML_EXTS, ScoreImportError, parse_score_file
from app.services.songs import new_record

SEED_DIR = Path(__file__).resolve().parent


def main() -> int:
    settings = get_settings()
    if not (settings.admin_email and settings.admin_password):
        print("Thiếu ADMIN_EMAIL / ADMIN_PASSWORD (đặt trong server/.env)")
        return 1
    engine = make_engine(settings)
    init_db(engine)
    ensure_admin(engine, settings)
    print(f"Admin: {settings.admin_email.strip().lower()}")

    files = sorted(p for p in SEED_DIR.iterdir() if p.suffix.lower() in MIDI_EXTS | MUSICXML_EXTS)
    if not files:
        print("Không có file nhạc trong seed/ (chạy seed/make_twinkle.py để tạo bài demo)")
        return 0
    if not analyzer_bridge.analyzer_available():
        print("Chưa có pianoai_analyzer.theory.pipeline -> bỏ qua import bài demo")
        return 0

    with Session(engine) as s:
        admin = s.exec(select(User).where(User.email == settings.admin_email.strip().lower())).one()
        for path in files:
            title = path.stem.replace("_", " ").title()
            exists = s.exec(select(SongRecord).where(SongRecord.owner_id == admin.id, SongRecord.title == title)).first()
            if exists:
                print(f"Bỏ qua (đã có): {title}")
                continue
            try:
                imported = parse_score_file(path.read_bytes(), path.name)
                song = analyzer_bridge.build_song(imported, song_id=new_id(), title=title, source="demo")
            except (ScoreImportError, analyzer_bridge.AnalyzerUnavailable) as e:
                print(f"Lỗi import {path.name}: {e}")
                continue
            s.add(new_record(song, admin.id, is_public=True))
            s.commit()
            print(f"Đã import: {title} ({song.id})")
    return 0


if __name__ == "__main__":
    sys.exit(main())

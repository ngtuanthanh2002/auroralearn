"""Kết nối CSDL (SQLModel 0.0.42 / SQLAlchemy 2.0.52). Dev: SQLite file. Production: Supabase PostgreSQL."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Optional

from fastapi import Request
from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine

from app.config import Settings


def normalize_database_url(url: str) -> str:
    """URL copy từ Supabase có dạng postgresql://... (SQLAlchemy mặc định psycopg2, không cài).
    Đổi sang driver psycopg 3 (`postgresql+psycopg://`)."""
    for prefix in ("postgresql://", "postgres://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix) :]
    return url


def make_engine(settings: Settings) -> Engine:
    url = normalize_database_url(settings.resolved_database_url)
    if url.startswith("sqlite"):
        settings.data_dir.mkdir(parents=True, exist_ok=True)
        # Worker nền dùng thread riêng -> cho phép dùng connection khác thread (mỗi thread tự mở Session).
        return create_engine(url, connect_args={"check_same_thread": False})
    # Supabase Session pooler có giới hạn số kết nối: pool nhỏ, kiểm tra kết nối trước khi dùng.
    # Giá trị khởi điểm, cần tinh chỉnh theo gói Supabase.
    return create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=5, pool_recycle=1800)


def init_db(engine: Engine, settings: Optional[Settings] = None) -> None:
    """Dev/test: tạo bảng trực tiếp. Production (AUTO_CREATE_TABLES=false): dùng Alembic."""
    from app import models  # noqa: F401  (đăng ký bảng)

    if settings is None or settings.auto_create_tables:
        SQLModel.metadata.create_all(engine)


def get_session(request: Request) -> Iterator[Session]:
    with Session(request.app.state.engine) as session:
        yield session

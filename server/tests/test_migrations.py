"""Alembic `upgrade head` phải tạo đúng schema như models (không lệch), mọi bảng mang tiền tố core_piano_."""

from pathlib import Path

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, inspect
from sqlmodel import SQLModel

from app import models  # noqa: F401
from app.models import TABLE_PREFIX

SERVER_DIR = Path(__file__).resolve().parents[1]
VERSION_TABLE = f"{TABLE_PREFIX}alembic_version"


def test_upgrade_head_matches_models(tmp_path, monkeypatch):
    db = tmp_path / "mig.sqlite3"
    url = f"sqlite:///{db.as_posix()}"
    monkeypatch.setenv("DATABASE_URL", url)
    cfg = Config(str(SERVER_DIR / "alembic.ini"))
    command.upgrade(cfg, "head")

    engine = create_engine(url)
    insp = inspect(engine)
    all_tables = set(insp.get_table_names())
    # Bảng phiên bản mang tiền tố riêng, không dùng tên chung "alembic_version" (database Supabase dùng chung).
    assert VERSION_TABLE in all_tables and "alembic_version" not in all_tables
    tables = all_tables - {VERSION_TABLE}
    assert tables == set(SQLModel.metadata.tables)
    assert all(t.startswith(TABLE_PREFIX) for t in all_tables)

    index_names = {ix["name"] for t in tables for ix in insp.get_indexes(t)}
    for expected in (
        "ix_core_piano_songs_public_updated",
        "ix_core_piano_songs_owner_updated",
        "ix_core_piano_jobs_owner_created",
        "ix_core_piano_jobs_status_created",
        "ix_core_piano_practice_sessions_user_started",
        "ix_core_piano_practice_sessions_user_song_started",
        "ix_core_piano_login_attempts_email_kind_created",
        "ix_core_piano_login_attempts_ip_kind_created",
    ):
        assert expected in index_names

    with engine.connect() as conn:
        ctx = MigrationContext.configure(conn, opts={"version_table": VERSION_TABLE})
        diffs = compare_metadata(ctx, SQLModel.metadata)
    assert diffs == []

    command.downgrade(cfg, "base")
    assert set(inspect(create_engine(url)).get_table_names()) - {VERSION_TABLE} == set()

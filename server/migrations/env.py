"""Alembic env (dựng từ template `alembic init` của Alembic 1.20.0).

- URL lấy từ Settings (DATABASE_URL trong server/.env), không ghi trong alembic.ini.
- Database Supabase dùng chung với hệ thống khác (đã kiểm tra 2026-09-13: schema public có hàng trăm bảng):
  - chỉ quản lý bảng có tiền tố `core_piano_` (autogenerate KHÔNG được đề xuất xoá bảng khác);
  - bảng phiên bản Alembic đặt tên `core_piano_alembic_version` thay cho `alembic_version` mặc định.
"""

from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool
from sqlmodel import SQLModel

from app import models  # noqa: F401  (đăng ký bảng vào metadata)
from app.config import Settings
from app.db import normalize_database_url
from app.models import TABLE_PREFIX

VERSION_TABLE = f"{TABLE_PREFIX}alembic_version"

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# "%" phải nhân đôi vì ConfigParser nội suy chuỗi.
config.set_main_option("sqlalchemy.url", normalize_database_url(Settings().resolved_database_url).replace("%", "%%"))

target_metadata = SQLModel.metadata


def include_name(name, type_, parent_names):
    if type_ == "table":
        return bool(name) and name.startswith(TABLE_PREFIX) and name != VERSION_TABLE
    return True


def run_migrations_offline() -> None:
    context.configure(
        url=config.get_main_option("sqlalchemy.url"),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        include_name=include_name,
        compare_type=True,
        version_table=VERSION_TABLE,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            include_name=include_name,
            compare_type=True,
            render_as_batch=connection.dialect.name == "sqlite",
            version_table=VERSION_TABLE,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()

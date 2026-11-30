"""tien do Hoc co ban

Revision ID: 0019
Revises: 0018
Create Date: 2026-11-23 10:00:00

Khách 2026-11-22: Học cơ bản chia cấp độ, học xong bài 1 mới mở bài 2. Bảng ghi bài nào đã hoàn thành cho tài khoản nào.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

# revision identifiers, used by Alembic.
revision: str = "0019"
down_revision: Union[str, Sequence[str], None] = "0018"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "core_piano_lesson_progress",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("lesson_id", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("completed_at", sa.DateTime(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("best_score", sa.Float(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["core_piano_users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "lesson_id", name="uq_core_piano_lesson_progress_user_lesson"),
    )
    # Bảng schema public trên Supabase mặc định đọc/ghi được bằng anon key -> bật RLS (không policy).
    if op.get_context().dialect.name == "postgresql":
        op.execute('ALTER TABLE "core_piano_lesson_progress" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    op.drop_table("core_piano_lesson_progress")

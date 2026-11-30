"""mini game: biet danh nguoi dung va bang diem

Revision ID: 0014
Revises: 0013
Create Date: 2026-11-07 01:30:00

- `core_piano_users.nickname`: tên hiện trên bảng xếp hạng (nullable, duy nhất).
- `core_piano_game_scores`: từng lượt chơi mini game đã được máy chủ chấm lại.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

# revision identifiers, used by Alembic.
revision: str = "0014"
down_revision: Union[str, Sequence[str], None] = "0013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("core_piano_users", schema=None) as batch_op:
        batch_op.add_column(sa.Column("nickname", sqlmodel.sql.sqltypes.AutoString(), nullable=True))
        batch_op.create_unique_constraint("uq_core_piano_users_nickname", ["nickname"])

    op.create_table(
        "core_piano_game_scores",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("song_id", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("difficulty", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("max_combo", sa.Integer(), nullable=False),
        sa.Column("perfect", sa.Integer(), nullable=False),
        sa.Column("good", sa.Integer(), nullable=False),
        sa.Column("miss", sa.Integer(), nullable=False),
        sa.Column("accuracy", sa.Float(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["song_id"], ["core_piano_songs.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["core_piano_users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("core_piano_game_scores", schema=None) as batch_op:
        batch_op.create_index("ix_core_piano_game_scores_song_diff_score", ["song_id", "difficulty", "score"], unique=False)
        batch_op.create_index("ix_core_piano_game_scores_user_song", ["user_id", "song_id"], unique=False)

    # Bảng schema public trên Supabase mặc định đọc/ghi được bằng anon key -> bật RLS (không policy).
    if op.get_context().dialect.name == "postgresql":
        op.execute('ALTER TABLE "core_piano_game_scores" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    with op.batch_alter_table("core_piano_game_scores", schema=None) as batch_op:
        batch_op.drop_index("ix_core_piano_game_scores_user_song")
        batch_op.drop_index("ix_core_piano_game_scores_song_diff_score")
    op.drop_table("core_piano_game_scores")
    with op.batch_alter_table("core_piano_users", schema=None) as batch_op:
        batch_op.drop_constraint("uq_core_piano_users_nickname", type_="unique")
        batch_op.drop_column("nickname")

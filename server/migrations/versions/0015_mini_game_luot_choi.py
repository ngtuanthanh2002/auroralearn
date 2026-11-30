"""mini game: bang luot choi (moi tai khoan 2 luot)

Revision ID: 0015
Revises: 0014
Create Date: 2026-11-08 10:00:00

`core_piano_game_attempts`: mỗi dòng là một lượt, ghi ngay khi người chơi bấm Bắt đầu.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

# revision identifiers, used by Alembic.
revision: str = "0015"
down_revision: Union[str, Sequence[str], None] = "0014"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "core_piano_game_attempts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("song_id", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("attempt_no", sa.Integer(), nullable=False),
        sa.Column("score_id", sa.Integer(), nullable=True),
        sa.Column("started_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["score_id"], ["core_piano_game_scores.id"]),
        sa.ForeignKeyConstraint(["song_id"], ["core_piano_songs.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["core_piano_users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "song_id", "attempt_no", name="uq_core_piano_game_attempts_user_song_no"),
    )
    with op.batch_alter_table("core_piano_game_attempts", schema=None) as batch_op:
        batch_op.create_index("ix_core_piano_game_attempts_song", ["song_id"], unique=False)
        batch_op.create_index("ix_core_piano_game_attempts_score", ["score_id"], unique=False)

    # Bảng schema public trên Supabase mặc định đọc/ghi được bằng anon key -> bật RLS (không policy).
    if op.get_context().dialect.name == "postgresql":
        op.execute('ALTER TABLE "core_piano_game_attempts" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    with op.batch_alter_table("core_piano_game_attempts", schema=None) as batch_op:
        batch_op.drop_index("ix_core_piano_game_attempts_score")
        batch_op.drop_index("ix_core_piano_game_attempts_song")
    op.drop_table("core_piano_game_attempts")

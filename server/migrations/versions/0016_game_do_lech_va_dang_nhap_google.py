"""mini game: do lech trung binh de xep hang khi bang diem; dang nhap Google

Revision ID: 0016
Revises: 0015
Create Date: 2026-11-09 10:00:00

- `core_piano_game_scores.mean_error_ms`: tiêu chí phụ khi bằng điểm (NULL với lượt chơi cũ).
- `core_piano_users.google_sub`: mã tài khoản Google đã liên kết (nullable, duy nhất).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

# revision identifiers, used by Alembic.
revision: str = "0016"
down_revision: Union[str, Sequence[str], None] = "0015"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("core_piano_game_scores", schema=None) as batch_op:
        batch_op.add_column(sa.Column("mean_error_ms", sa.Float(), nullable=True))
    with op.batch_alter_table("core_piano_users", schema=None) as batch_op:
        batch_op.add_column(sa.Column("google_sub", sqlmodel.sql.sqltypes.AutoString(), nullable=True))
        batch_op.create_unique_constraint("uq_core_piano_users_google_sub", ["google_sub"])


def downgrade() -> None:
    with op.batch_alter_table("core_piano_users", schema=None) as batch_op:
        batch_op.drop_constraint("uq_core_piano_users_google_sub", type_="unique")
        batch_op.drop_column("google_sub")
    with op.batch_alter_table("core_piano_game_scores", schema=None) as batch_op:
        batch_op.drop_column("mean_error_ms")

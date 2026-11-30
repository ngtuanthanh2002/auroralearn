"""them cot anh bia cho bai hat

Revision ID: 0013
Revises: 0012
Create Date: 2026-10-25 12:00:00

Cột chuỗi nullable (khóa lưu trữ của ảnh bìa). Bài cũ để trống: thư viện vẫn hiện hình nốt như trước.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

# revision identifiers, used by Alembic.
revision: str = "0013"
down_revision: Union[str, Sequence[str], None] = "0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("core_piano_songs", sa.Column("cover_key", sqlmodel.sql.sqltypes.AutoString(), nullable=True))


def downgrade() -> None:
    op.drop_column("core_piano_songs", "cover_key")

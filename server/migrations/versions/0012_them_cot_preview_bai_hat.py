"""them cot preview cho bai hat (anh xem truoc trong thu vien)

Revision ID: 0012
Revises: 0011
Create Date: 2026-10-22 23:30:00

Cột JSON nullable; bài cũ được tính bù khi liệt kê (services/songs.ensure_preview), không cần data migration.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0012"
down_revision: Union[str, Sequence[str], None] = "0011"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "core_piano_songs",
        sa.Column("preview", sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("core_piano_songs", "preview")

"""them loai job (audio / doc anh sheet)

Revision ID: 0007
Revises: 0006
Create Date: 2026-09-19 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = '0007'
down_revision: Union[str, Sequence[str], None] = '0006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('core_piano_jobs', schema=None) as batch_op:
        # server_default: các job đã có đều là phân tích âm thanh.
        batch_op.add_column(
            sa.Column('kind', sqlmodel.sql.sqltypes.AutoString(), nullable=False, server_default='audio')
        )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('core_piano_jobs', schema=None) as batch_op:
        batch_op.drop_column('kind')

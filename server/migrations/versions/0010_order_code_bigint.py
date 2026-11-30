"""doi order_code thanh BIGINT (ma don PayOS la moc thoi gian mili giay)

Revision ID: 0010
Revises: 0009
Create Date: 2026-10-04 10:50:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0010'
down_revision: Union[str, Sequence[str], None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('core_piano_payments') as batch_op:
        batch_op.alter_column('order_code', existing_type=sa.Integer(), type_=sa.BigInteger(), existing_nullable=False)


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('core_piano_payments') as batch_op:
        batch_op.alter_column('order_code', existing_type=sa.BigInteger(), type_=sa.Integer(), existing_nullable=False)

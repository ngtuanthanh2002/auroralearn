"""goi B2B: so giao vien toi da va so hoc sinh moi giao vien

Revision ID: 0017
Revises: 0016
Create Date: 2026-11-17 21:30:00

Khách chốt 2026-11-17: một gói có tối đa 5 giáo viên, mỗi giáo viên tối đa 20 học sinh. Trường đã có
nhận luôn giá trị mặc định 5 / 20 (admin sửa được ở /admin/orgs). 0 = không giới hạn.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0017"
down_revision: Union[str, Sequence[str], None] = "0016"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("core_piano_orgs", schema=None) as batch_op:
        batch_op.add_column(sa.Column("teacher_limit", sa.Integer(), server_default="5", nullable=False))
        batch_op.add_column(sa.Column("students_per_teacher", sa.Integer(), server_default="20", nullable=False))


def downgrade() -> None:
    with op.batch_alter_table("core_piano_orgs", schema=None) as batch_op:
        batch_op.drop_column("students_per_teacher")
        batch_op.drop_column("teacher_limit")

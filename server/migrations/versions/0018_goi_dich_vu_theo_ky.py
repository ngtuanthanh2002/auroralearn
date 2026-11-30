"""goi dich vu theo ky: han muc tong theo ky, Pay-per-song, luot tai bai cua trung tam, nhac luyen tap

Revision ID: 0018
Revises: 0017
Create Date: 2026-11-19 22:53:31.979329

Theo file "AURORA_Cac_goi_dich_vu_cap_nhat.docx" khách gửi 2026-11-19 (xem app/services/billing.py).
Gói Premium đang còn hạn được chuyển thành một kỳ (`source = migrated`) với hạn mức của mã gói đã mua.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = '0018'
down_revision: Union[str, Sequence[str], None] = '0017'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('core_piano_plan_periods',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('kind', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('plan_code', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('source', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('payment_id', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('starts_at', sa.DateTime(), nullable=False),
    sa.Column('ends_at', sa.DateTime(), nullable=False),
    sa.Column('upload_quota', sa.Integer(), nullable=False),
    sa.Column('chat_quota', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['payment_id'], ['core_piano_payments.id'], ),
    sa.ForeignKeyConstraint(['user_id'], ['core_piano_users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('core_piano_plan_periods', schema=None) as batch_op:
        batch_op.create_index('ix_core_piano_plan_periods_ends', ['ends_at'], unique=False)
        batch_op.create_index('ix_core_piano_plan_periods_payment', ['payment_id'], unique=False)
        batch_op.create_index('ix_core_piano_plan_periods_user_ends', ['user_id', 'ends_at'], unique=False)

    with op.batch_alter_table('core_piano_chat_messages', schema=None) as batch_op:
        batch_op.add_column(sa.Column('period_id', sa.Integer(), nullable=True))
        batch_op.create_index('ix_core_piano_chat_messages_period', ['period_id'], unique=False)
        batch_op.create_foreign_key('fk_core_piano_chat_messages_period', 'core_piano_plan_periods', ['period_id'], ['id'])

    with op.batch_alter_table('core_piano_jobs', schema=None) as batch_op:
        batch_op.add_column(sa.Column('period_id', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('org_id', sqlmodel.sql.sqltypes.AutoString(), nullable=True))
        batch_op.create_index('ix_core_piano_jobs_org_created', ['org_id', 'created_at'], unique=False)
        batch_op.create_index('ix_core_piano_jobs_period', ['period_id'], unique=False)
        batch_op.create_foreign_key('fk_core_piano_jobs_org', 'core_piano_orgs', ['org_id'], ['id'])
        batch_op.create_foreign_key('fk_core_piano_jobs_period', 'core_piano_plan_periods', ['period_id'], ['id'])

    with op.batch_alter_table('core_piano_orgs', schema=None) as batch_op:
        batch_op.add_column(sa.Column('upload_quota_monthly', sa.Integer(), server_default='50', nullable=False))

    with op.batch_alter_table('core_piano_songs', schema=None) as batch_op:
        batch_op.add_column(sa.Column('pack_period_id', sa.Integer(), nullable=True))
        batch_op.create_index('ix_core_piano_songs_pack_period', ['pack_period_id'], unique=False)
        batch_op.create_foreign_key('fk_core_piano_songs_pack_period', 'core_piano_plan_periods', ['pack_period_id'], ['id'])

    with op.batch_alter_table('core_piano_users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('practice_reminders', sa.Boolean(), server_default=sa.text('true'), nullable=False))
        batch_op.add_column(sa.Column('practice_reminded_at', sa.DateTime(), nullable=True))

    # Bảng schema public trên Supabase mặc định đọc/ghi được bằng anon key -> bật RLS (không policy).
    if op.get_context().dialect.name == "postgresql":
        op.execute('ALTER TABLE "core_piano_plan_periods" ENABLE ROW LEVEL SECURITY')

    # Gói Premium đang còn hạn -> một kỳ với hạn mức của mã gói (số khách chốt 2026-11-19). Viết bằng một câu
    # INSERT ... SELECT để chạy được cả khi sinh file SQL cho Supabase (`alembic upgrade --sql`, không đọc được dữ liệu).
    now = "(now() AT TIME ZONE 'utc')" if op.get_context().dialect.name == "postgresql" else "CURRENT_TIMESTAMP"
    op.execute(
        "INSERT INTO core_piano_plan_periods "
        "(user_id, kind, plan_code, source, starts_at, ends_at, upload_quota, chat_quota, created_at) "
        "SELECT user_id, 'premium', plan_code, 'migrated', started_at, expires_at, "
        "CASE plan_code WHEN 'premium_6m' THEN 100 WHEN 'premium_12m' THEN 250 ELSE 15 END, "
        "CASE plan_code WHEN 'premium_6m' THEN 650 WHEN 'premium_12m' THEN 1300 ELSE 100 END, "
        f"{now} FROM core_piano_subscriptions WHERE expires_at > {now}"
    )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('core_piano_users', schema=None) as batch_op:
        batch_op.drop_column('practice_reminded_at')
        batch_op.drop_column('practice_reminders')

    with op.batch_alter_table('core_piano_songs', schema=None) as batch_op:
        batch_op.drop_constraint('fk_core_piano_songs_pack_period', type_='foreignkey')
        batch_op.drop_index('ix_core_piano_songs_pack_period')
        batch_op.drop_column('pack_period_id')

    with op.batch_alter_table('core_piano_orgs', schema=None) as batch_op:
        batch_op.drop_column('upload_quota_monthly')

    with op.batch_alter_table('core_piano_jobs', schema=None) as batch_op:
        batch_op.drop_constraint('fk_core_piano_jobs_period', type_='foreignkey')
        batch_op.drop_constraint('fk_core_piano_jobs_org', type_='foreignkey')
        batch_op.drop_index('ix_core_piano_jobs_period')
        batch_op.drop_index('ix_core_piano_jobs_org_created')
        batch_op.drop_column('org_id')
        batch_op.drop_column('period_id')

    with op.batch_alter_table('core_piano_chat_messages', schema=None) as batch_op:
        batch_op.drop_constraint('fk_core_piano_chat_messages_period', type_='foreignkey')
        batch_op.drop_index('ix_core_piano_chat_messages_period')
        batch_op.drop_column('period_id')

    with op.batch_alter_table('core_piano_plan_periods', schema=None) as batch_op:
        batch_op.drop_index('ix_core_piano_plan_periods_user_ends')
        batch_op.drop_index('ix_core_piano_plan_periods_payment')
        batch_op.drop_index('ix_core_piano_plan_periods_ends')

    op.drop_table('core_piano_plan_periods')

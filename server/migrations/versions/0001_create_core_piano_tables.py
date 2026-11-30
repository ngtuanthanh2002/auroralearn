"""create core_piano tables

Revision ID: 0001
Revises:
Create Date: 2026-09-13 23:06:58.614879

Sinh bằng `alembic revision --autogenerate` rồi chỉnh tay:
- Autogenerate render `postgresql.JSONB(astext_type=Text())` nhưng không import `Text` -> đổi thành `sa.Text()`
  (test tests/test_migrations.py phát hiện).
- Bật Row Level Security cho mọi bảng trên PostgreSQL (Supabase): bảng trong schema public mặc định
  đọc/ghi được qua Data API bằng anon key nếu không bật RLS. Không tạo policy nào -> anon/authenticated
  không truy cập được; server kết nối bằng role postgres (có bypassrls theo docs Supabase) nên không bị ảnh hưởng.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '0001'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = (
    'core_piano_login_attempts',
    'core_piano_users',
    'core_piano_jobs',
    'core_piano_songs',
    'core_piano_practice_sessions',
    'core_piano_song_versions',
)


def _json() -> sa.types.TypeEngine:
    return sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql')


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('core_piano_login_attempts',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('kind', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('email', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('ip', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('success', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('core_piano_login_attempts', schema=None) as batch_op:
        batch_op.create_index('ix_core_piano_login_attempts_created', ['created_at'], unique=False)
        batch_op.create_index('ix_core_piano_login_attempts_email_kind_created', ['email', 'kind', 'created_at'], unique=False)
        batch_op.create_index('ix_core_piano_login_attempts_ip_kind_created', ['ip', 'kind', 'created_at'], unique=False)

    op.create_table('core_piano_users',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('email', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('password_hash', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('is_admin', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('email', name='uq_core_piano_users_email')
    )
    op.create_table('core_piano_jobs',
    sa.Column('id', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('owner_id', sa.Integer(), nullable=False),
    sa.Column('title', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('artist', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('status', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('message', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('error', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('input_key', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('input_ext', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('input_duration_sec', sa.Float(), nullable=True),
    sa.Column('song_id', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('timings', _json(), nullable=False),
    sa.Column('dispatcher', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('attempt', sa.Integer(), nullable=False),
    sa.Column('kaggle_dataset', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.Column('updated_at', sa.DateTime(), nullable=False),
    sa.Column('started_at', sa.DateTime(), nullable=True),
    sa.Column('finished_at', sa.DateTime(), nullable=True),
    sa.ForeignKeyConstraint(['owner_id'], ['core_piano_users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('core_piano_jobs', schema=None) as batch_op:
        batch_op.create_index('ix_core_piano_jobs_owner_created', ['owner_id', 'created_at'], unique=False)
        batch_op.create_index(batch_op.f('ix_core_piano_jobs_song_id'), ['song_id'], unique=False)
        batch_op.create_index('ix_core_piano_jobs_status_created', ['status', 'created_at'], unique=False)

    op.create_table('core_piano_songs',
    sa.Column('id', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('owner_id', sa.Integer(), nullable=False),
    sa.Column('title', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('artist', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('source', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('duration_sec', sa.Float(), nullable=False),
    sa.Column('bpm', sa.Float(), nullable=False),
    sa.Column('key', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('is_public', sa.Boolean(), nullable=False),
    sa.Column('data', _json(), nullable=False),
    sa.Column('midi_key', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('musicxml_key', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('analysis_log_key', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('job_id', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.Column('updated_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['owner_id'], ['core_piano_users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('core_piano_songs', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_core_piano_songs_job_id'), ['job_id'], unique=False)
        batch_op.create_index('ix_core_piano_songs_owner_updated', ['owner_id', 'updated_at'], unique=False)
        batch_op.create_index('ix_core_piano_songs_public_updated', ['is_public', 'updated_at'], unique=False)

    op.create_table('core_piano_practice_sessions',
    sa.Column('id', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('song_id', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('difficulty', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('mode', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('tempo_factor', sa.Float(), nullable=False),
    sa.Column('hand', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('input_source', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('started_at', sa.DateTime(), nullable=False),
    sa.Column('duration_sec', sa.Float(), nullable=False),
    sa.Column('range_start', sa.Float(), nullable=False),
    sa.Column('range_end', sa.Float(), nullable=False),
    sa.Column('overall', sa.Float(), nullable=False),
    sa.Column('note_accuracy', sa.Float(), nullable=False),
    sa.Column('precision', sa.Float(), nullable=False),
    sa.Column('f1', sa.Float(), nullable=False),
    sa.Column('timing', _json(), nullable=False),
    sa.Column('note_events', _json(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['song_id'], ['core_piano_songs.id'], ),
    sa.ForeignKeyConstraint(['user_id'], ['core_piano_users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('core_piano_practice_sessions', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_core_piano_practice_sessions_song_id'), ['song_id'], unique=False)
        batch_op.create_index('ix_core_piano_practice_sessions_user_song_started', ['user_id', 'song_id', 'started_at'], unique=False)
        batch_op.create_index('ix_core_piano_practice_sessions_user_started', ['user_id', 'started_at'], unique=False)

    op.create_table('core_piano_song_versions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('song_id', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('version', sa.Integer(), nullable=False),
    sa.Column('data', _json(), nullable=False),
    sa.Column('created_by', sa.Integer(), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['created_by'], ['core_piano_users.id'], ),
    sa.ForeignKeyConstraint(['song_id'], ['core_piano_songs.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('song_id', 'version', name='uq_core_piano_song_versions_song_version')
    )
    with op.batch_alter_table('core_piano_song_versions', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_core_piano_song_versions_created_by'), ['created_by'], unique=False)

    # get_context() dùng được cả ở chế độ offline (`alembic upgrade head --sql`), get_bind() thì không.
    if op.get_context().dialect.name == 'postgresql':
        # Kể cả bảng phiên bản Alembic (cũng nằm trong schema public, tránh bị ghi đè qua Data API).
        for table in (*TABLES, 'core_piano_alembic_version'):
            op.execute(f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('core_piano_song_versions', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_core_piano_song_versions_created_by'))

    op.drop_table('core_piano_song_versions')
    with op.batch_alter_table('core_piano_practice_sessions', schema=None) as batch_op:
        batch_op.drop_index('ix_core_piano_practice_sessions_user_started')
        batch_op.drop_index('ix_core_piano_practice_sessions_user_song_started')
        batch_op.drop_index(batch_op.f('ix_core_piano_practice_sessions_song_id'))

    op.drop_table('core_piano_practice_sessions')
    with op.batch_alter_table('core_piano_songs', schema=None) as batch_op:
        batch_op.drop_index('ix_core_piano_songs_public_updated')
        batch_op.drop_index('ix_core_piano_songs_owner_updated')
        batch_op.drop_index(batch_op.f('ix_core_piano_songs_job_id'))

    op.drop_table('core_piano_songs')
    with op.batch_alter_table('core_piano_jobs', schema=None) as batch_op:
        batch_op.drop_index('ix_core_piano_jobs_status_created')
        batch_op.drop_index(batch_op.f('ix_core_piano_jobs_song_id'))
        batch_op.drop_index('ix_core_piano_jobs_owner_created')

    op.drop_table('core_piano_jobs')
    op.drop_table('core_piano_users')
    with op.batch_alter_table('core_piano_login_attempts', schema=None) as batch_op:
        batch_op.drop_index('ix_core_piano_login_attempts_ip_kind_created')
        batch_op.drop_index('ix_core_piano_login_attempts_email_kind_created')
        batch_op.drop_index('ix_core_piano_login_attempts_created')

    op.drop_table('core_piano_login_attempts')

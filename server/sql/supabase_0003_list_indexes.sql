-- Running upgrade 0002 -> 0003

CREATE INDEX ix_core_piano_jobs_created ON core_piano_jobs (created_at);

CREATE INDEX ix_core_piano_songs_updated ON core_piano_songs (updated_at);

CREATE INDEX ix_core_piano_users_is_admin ON core_piano_users (is_admin);

UPDATE core_piano_alembic_version SET version_num='0003' WHERE core_piano_alembic_version.version_num = '0002';


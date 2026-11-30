BEGIN;

-- Running upgrade 0006 -> 0007

ALTER TABLE core_piano_jobs ADD COLUMN kind VARCHAR DEFAULT 'audio' NOT NULL;

UPDATE core_piano_alembic_version SET version_num='0007' WHERE core_piano_alembic_version.version_num = '0006';

COMMIT;


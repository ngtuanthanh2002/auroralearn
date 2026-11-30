BEGIN;

-- Running upgrade 0011 -> 0012

ALTER TABLE core_piano_songs ADD COLUMN preview JSONB;

UPDATE core_piano_alembic_version SET version_num='0012' WHERE core_piano_alembic_version.version_num = '0011';

COMMIT;


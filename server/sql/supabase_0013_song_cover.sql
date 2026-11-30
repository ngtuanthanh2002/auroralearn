BEGIN;

-- Running upgrade 0012 -> 0013

ALTER TABLE core_piano_songs ADD COLUMN cover_key VARCHAR;

UPDATE core_piano_alembic_version SET version_num='0013' WHERE core_piano_alembic_version.version_num = '0012';

COMMIT;


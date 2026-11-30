-- Running upgrade 0001 -> 0002

ALTER TABLE core_piano_users ADD COLUMN token_version INTEGER DEFAULT '0' NOT NULL;

UPDATE core_piano_alembic_version SET version_num='0002' WHERE core_piano_alembic_version.version_num = '0001';


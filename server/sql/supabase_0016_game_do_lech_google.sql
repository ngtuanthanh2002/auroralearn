BEGIN;

-- Running upgrade 0015 -> 0016

ALTER TABLE core_piano_game_scores ADD COLUMN mean_error_ms FLOAT;

ALTER TABLE core_piano_users ADD COLUMN google_sub VARCHAR;

ALTER TABLE core_piano_users ADD CONSTRAINT uq_core_piano_users_google_sub UNIQUE (google_sub);

UPDATE core_piano_alembic_version SET version_num='0016' WHERE core_piano_alembic_version.version_num = '0015';

COMMIT;


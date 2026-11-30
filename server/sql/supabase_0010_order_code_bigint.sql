BEGIN;

-- Running upgrade 0009 -> 0010

ALTER TABLE core_piano_payments ALTER COLUMN order_code TYPE BIGINT;

UPDATE core_piano_alembic_version SET version_num='0010' WHERE core_piano_alembic_version.version_num = '0009';

COMMIT;


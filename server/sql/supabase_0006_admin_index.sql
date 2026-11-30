BEGIN;

-- Running upgrade 0005 -> 0006

CREATE INDEX ix_core_piano_payments_created ON core_piano_payments (created_at);

UPDATE core_piano_alembic_version SET version_num='0006' WHERE core_piano_alembic_version.version_num = '0005';

COMMIT;


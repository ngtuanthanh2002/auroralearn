BEGIN;

-- Running upgrade 0016 -> 0017

ALTER TABLE core_piano_orgs ADD COLUMN teacher_limit INTEGER DEFAULT '5' NOT NULL;

ALTER TABLE core_piano_orgs ADD COLUMN students_per_teacher INTEGER DEFAULT '20' NOT NULL;

UPDATE core_piano_alembic_version SET version_num='0017' WHERE core_piano_alembic_version.version_num = '0016';

COMMIT;


BEGIN;

-- Running upgrade 0018 -> 0019

CREATE TABLE core_piano_lesson_progress (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    lesson_id VARCHAR NOT NULL, 
    completed_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    attempts INTEGER NOT NULL, 
    best_score FLOAT, 
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id), 
    CONSTRAINT uq_core_piano_lesson_progress_user_lesson UNIQUE (user_id, lesson_id)
);

ALTER TABLE "core_piano_lesson_progress" ENABLE ROW LEVEL SECURITY;

UPDATE core_piano_alembic_version SET version_num='0019' WHERE core_piano_alembic_version.version_num = '0018';

COMMIT;


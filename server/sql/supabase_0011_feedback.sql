BEGIN;

-- Running upgrade 0010 -> 0011

CREATE TABLE core_piano_feedback (
    id SERIAL NOT NULL, 
    user_id INTEGER, 
    ip VARCHAR, 
    rating INTEGER NOT NULL, 
    tags JSONB NOT NULL, 
    comment VARCHAR, 
    allow_quote BOOLEAN NOT NULL, 
    song_id VARCHAR, 
    song_title VARCHAR, 
    session_id VARCHAR, 
    mode VARCHAR, 
    instrument VARCHAR, 
    input_source VARCHAR, 
    score FLOAT, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id)
);

CREATE INDEX ix_core_piano_feedback_created ON core_piano_feedback (created_at);

CREATE INDEX ix_core_piano_feedback_rating_created ON core_piano_feedback (rating, created_at);

CREATE INDEX ix_core_piano_feedback_user_created ON core_piano_feedback (user_id, created_at);

ALTER TABLE "core_piano_feedback" ENABLE ROW LEVEL SECURITY;

UPDATE core_piano_alembic_version SET version_num='0011' WHERE core_piano_alembic_version.version_num = '0010';

COMMIT;


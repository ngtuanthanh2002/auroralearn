BEGIN;

-- Running upgrade 0014 -> 0015

CREATE TABLE core_piano_game_attempts (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    song_id VARCHAR NOT NULL, 
    attempt_no INTEGER NOT NULL, 
    score_id INTEGER, 
    started_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(score_id) REFERENCES core_piano_game_scores (id), 
    FOREIGN KEY(song_id) REFERENCES core_piano_songs (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id), 
    CONSTRAINT uq_core_piano_game_attempts_user_song_no UNIQUE (user_id, song_id, attempt_no)
);

CREATE INDEX ix_core_piano_game_attempts_song ON core_piano_game_attempts (song_id);

CREATE INDEX ix_core_piano_game_attempts_score ON core_piano_game_attempts (score_id);

ALTER TABLE "core_piano_game_attempts" ENABLE ROW LEVEL SECURITY;

UPDATE core_piano_alembic_version SET version_num='0015' WHERE core_piano_alembic_version.version_num = '0014';

COMMIT;


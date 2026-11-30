BEGIN;

-- Running upgrade 0013 -> 0014

ALTER TABLE core_piano_users ADD COLUMN nickname VARCHAR;

ALTER TABLE core_piano_users ADD CONSTRAINT uq_core_piano_users_nickname UNIQUE (nickname);

CREATE TABLE core_piano_game_scores (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    song_id VARCHAR NOT NULL, 
    difficulty VARCHAR NOT NULL, 
    score INTEGER NOT NULL, 
    max_combo INTEGER NOT NULL, 
    perfect INTEGER NOT NULL, 
    good INTEGER NOT NULL, 
    miss INTEGER NOT NULL, 
    accuracy FLOAT NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(song_id) REFERENCES core_piano_songs (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id)
);

CREATE INDEX ix_core_piano_game_scores_song_diff_score ON core_piano_game_scores (song_id, difficulty, score);

CREATE INDEX ix_core_piano_game_scores_user_song ON core_piano_game_scores (user_id, song_id);

ALTER TABLE "core_piano_game_scores" ENABLE ROW LEVEL SECURITY;

UPDATE core_piano_alembic_version SET version_num='0014' WHERE core_piano_alembic_version.version_num = '0013';

COMMIT;


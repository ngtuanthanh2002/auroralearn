BEGIN;

-- Running upgrade 0007 -> 0008

CREATE TABLE core_piano_copyright_reports (
    id SERIAL NOT NULL, 
    song_id VARCHAR, 
    song_title VARCHAR NOT NULL, 
    reporter_id INTEGER, 
    name VARCHAR NOT NULL, 
    email VARCHAR NOT NULL, 
    reason VARCHAR NOT NULL, 
    evidence_url VARCHAR, 
    status VARCHAR NOT NULL, 
    resolution_note VARCHAR, 
    resolved_by INTEGER, 
    resolved_at TIMESTAMP WITHOUT TIME ZONE, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(reporter_id) REFERENCES core_piano_users (id), 
    FOREIGN KEY(resolved_by) REFERENCES core_piano_users (id), 
    FOREIGN KEY(song_id) REFERENCES core_piano_songs (id)
);

CREATE INDEX ix_core_piano_copyright_reports_reporter ON core_piano_copyright_reports (reporter_id);

CREATE INDEX ix_core_piano_copyright_reports_resolved_by ON core_piano_copyright_reports (resolved_by);

CREATE INDEX ix_core_piano_copyright_reports_song ON core_piano_copyright_reports (song_id);

CREATE INDEX ix_core_piano_copyright_reports_status_created ON core_piano_copyright_reports (status, created_at);

ALTER TABLE core_piano_jobs ADD COLUMN rights_confirmed_at TIMESTAMP WITHOUT TIME ZONE;

ALTER TABLE core_piano_songs ADD COLUMN publish_state VARCHAR DEFAULT 'private' NOT NULL;

ALTER TABLE core_piano_songs ADD COLUMN publish_requested_at TIMESTAMP WITHOUT TIME ZONE;

ALTER TABLE core_piano_songs ADD COLUMN moderation_note VARCHAR;

ALTER TABLE core_piano_songs ADD COLUMN rights_confirmed_at TIMESTAMP WITHOUT TIME ZONE;

CREATE INDEX ix_core_piano_songs_publish_state_requested ON core_piano_songs (publish_state, publish_requested_at);

UPDATE core_piano_songs SET publish_state = 'public' WHERE is_public = true;

ALTER TABLE "core_piano_copyright_reports" ENABLE ROW LEVEL SECURITY;

UPDATE core_piano_alembic_version SET version_num='0008' WHERE core_piano_alembic_version.version_num = '0007';

COMMIT;


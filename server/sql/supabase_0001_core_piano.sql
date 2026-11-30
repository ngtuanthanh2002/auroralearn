-- =====================================================================================
-- PianoAI | Tạo bảng core_piano_* trên Supabase (PostgreSQL) - migration 0001
-- Sinh tự động từ server/migrations bằng: alembic upgrade head --sql  (KHÔNG sửa tay nội dung bảng)
--
-- Cách chạy: Supabase Dashboard > SQL Editor > dán toàn bộ file > Run. Chỉ chạy MỘT lần.
-- - Tạo 6 bảng core_piano_*, index, khoá ngoại, bật Row Level Security (không policy -> anon key không đọc/ghi được).
-- - Tạo bảng core_piano_alembic_version và ghi phiên bản 0001: container API sẽ KHÔNG tạo lại bảng
--   (entrypoint chạy `alembic upgrade head`, thấy đã ở 0001 thì bỏ qua).
-- - Không đụng bảng hay bucket của hệ thống khác.
-- =====================================================================================

BEGIN;

CREATE TABLE core_piano_alembic_version (
    version_num VARCHAR(32) NOT NULL, 
    CONSTRAINT core_piano_alembic_version_pkc PRIMARY KEY (version_num)
);

-- Running upgrade  -> 0001

CREATE TABLE core_piano_login_attempts (
    id SERIAL NOT NULL, 
    kind VARCHAR NOT NULL, 
    email VARCHAR NOT NULL, 
    ip VARCHAR NOT NULL, 
    success BOOLEAN NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id)
);

CREATE INDEX ix_core_piano_login_attempts_created ON core_piano_login_attempts (created_at);

CREATE INDEX ix_core_piano_login_attempts_email_kind_created ON core_piano_login_attempts (email, kind, created_at);

CREATE INDEX ix_core_piano_login_attempts_ip_kind_created ON core_piano_login_attempts (ip, kind, created_at);

CREATE TABLE core_piano_users (
    id SERIAL NOT NULL, 
    email VARCHAR NOT NULL, 
    password_hash VARCHAR NOT NULL, 
    is_admin BOOLEAN NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    CONSTRAINT uq_core_piano_users_email UNIQUE (email)
);

CREATE TABLE core_piano_jobs (
    id VARCHAR NOT NULL, 
    owner_id INTEGER NOT NULL, 
    title VARCHAR NOT NULL, 
    artist VARCHAR, 
    status VARCHAR NOT NULL, 
    message VARCHAR, 
    error VARCHAR, 
    input_key VARCHAR NOT NULL, 
    input_ext VARCHAR NOT NULL, 
    input_duration_sec FLOAT, 
    song_id VARCHAR, 
    timings JSONB NOT NULL, 
    dispatcher VARCHAR NOT NULL, 
    attempt INTEGER NOT NULL, 
    kaggle_dataset VARCHAR, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    started_at TIMESTAMP WITHOUT TIME ZONE, 
    finished_at TIMESTAMP WITHOUT TIME ZONE, 
    PRIMARY KEY (id), 
    FOREIGN KEY(owner_id) REFERENCES core_piano_users (id)
);

CREATE INDEX ix_core_piano_jobs_owner_created ON core_piano_jobs (owner_id, created_at);

CREATE INDEX ix_core_piano_jobs_song_id ON core_piano_jobs (song_id);

CREATE INDEX ix_core_piano_jobs_status_created ON core_piano_jobs (status, created_at);

CREATE TABLE core_piano_songs (
    id VARCHAR NOT NULL, 
    owner_id INTEGER NOT NULL, 
    title VARCHAR NOT NULL, 
    artist VARCHAR, 
    source VARCHAR NOT NULL, 
    duration_sec FLOAT NOT NULL, 
    bpm FLOAT NOT NULL, 
    key VARCHAR, 
    is_public BOOLEAN NOT NULL, 
    data JSONB NOT NULL, 
    midi_key VARCHAR, 
    musicxml_key VARCHAR, 
    analysis_log_key VARCHAR, 
    job_id VARCHAR, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(owner_id) REFERENCES core_piano_users (id)
);

CREATE INDEX ix_core_piano_songs_job_id ON core_piano_songs (job_id);

CREATE INDEX ix_core_piano_songs_owner_updated ON core_piano_songs (owner_id, updated_at);

CREATE INDEX ix_core_piano_songs_public_updated ON core_piano_songs (is_public, updated_at);

CREATE TABLE core_piano_practice_sessions (
    id VARCHAR NOT NULL, 
    user_id INTEGER NOT NULL, 
    song_id VARCHAR NOT NULL, 
    difficulty VARCHAR NOT NULL, 
    mode VARCHAR NOT NULL, 
    tempo_factor FLOAT NOT NULL, 
    hand VARCHAR NOT NULL, 
    input_source VARCHAR NOT NULL, 
    started_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    duration_sec FLOAT NOT NULL, 
    range_start FLOAT NOT NULL, 
    range_end FLOAT NOT NULL, 
    overall FLOAT NOT NULL, 
    note_accuracy FLOAT NOT NULL, 
    precision FLOAT NOT NULL, 
    f1 FLOAT NOT NULL, 
    timing JSONB NOT NULL, 
    note_events JSONB NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(song_id) REFERENCES core_piano_songs (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id)
);

CREATE INDEX ix_core_piano_practice_sessions_song_id ON core_piano_practice_sessions (song_id);

CREATE INDEX ix_core_piano_practice_sessions_user_song_started ON core_piano_practice_sessions (user_id, song_id, started_at);

CREATE INDEX ix_core_piano_practice_sessions_user_started ON core_piano_practice_sessions (user_id, started_at);

CREATE TABLE core_piano_song_versions (
    id SERIAL NOT NULL, 
    song_id VARCHAR NOT NULL, 
    version INTEGER NOT NULL, 
    data JSONB NOT NULL, 
    created_by INTEGER, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(created_by) REFERENCES core_piano_users (id), 
    FOREIGN KEY(song_id) REFERENCES core_piano_songs (id), 
    CONSTRAINT uq_core_piano_song_versions_song_version UNIQUE (song_id, version)
);

CREATE INDEX ix_core_piano_song_versions_created_by ON core_piano_song_versions (created_by);

ALTER TABLE "core_piano_login_attempts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_users" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_jobs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_songs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_practice_sessions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_song_versions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_alembic_version" ENABLE ROW LEVEL SECURITY;

INSERT INTO core_piano_alembic_version (version_num) VALUES ('0001') RETURNING core_piano_alembic_version.version_num;

COMMIT;

-- =====================================================================================
-- Bucket Supabase Storage cho file của PianoAI (riêng tư)
-- Cú pháp theo docs Supabase "Creating buckets". Chạy lại không lỗi nhờ ON CONFLICT.
-- S3 access key KHÔNG tạo được bằng SQL: vào Storage > Settings > S3 connection để tạo.
-- =====================================================================================
insert into storage.buckets (id, name, public)
values ('core-piano-files', 'core-piano-files', false)
on conflict (id) do nothing;

-- =====================================================================================
-- Kiểm tra sau khi chạy (chạy riêng từng câu nếu muốn xem kết quả)
-- =====================================================================================
-- select table_name from information_schema.tables where table_schema = 'public' and table_name like 'core_piano%' order by 1;
-- select relname, relrowsecurity from pg_class where relkind = 'r' and relname like 'core_piano%' order by 1;
-- select indexname from pg_indexes where schemaname = 'public' and tablename like 'core_piano%' order by 1;
-- select * from core_piano_alembic_version;
-- select id, name, public from storage.buckets where id = 'core-piano-files';

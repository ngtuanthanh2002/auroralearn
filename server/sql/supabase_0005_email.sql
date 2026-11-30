BEGIN;

-- Running upgrade 0004 -> 0005

CREATE TABLE core_piano_auth_tokens (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    kind VARCHAR NOT NULL, 
    token_hash VARCHAR NOT NULL, 
    expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    used_at TIMESTAMP WITHOUT TIME ZONE, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id), 
    CONSTRAINT uq_core_piano_auth_tokens_hash UNIQUE (token_hash)
);

CREATE INDEX ix_core_piano_auth_tokens_expires ON core_piano_auth_tokens (expires_at);

CREATE INDEX ix_core_piano_auth_tokens_user_kind ON core_piano_auth_tokens (user_id, kind);

ALTER TABLE core_piano_users ADD COLUMN email_verified BOOLEAN DEFAULT false NOT NULL;

ALTER TABLE "core_piano_auth_tokens" ENABLE ROW LEVEL SECURITY;

UPDATE core_piano_alembic_version SET version_num='0005' WHERE core_piano_alembic_version.version_num = '0004';

COMMIT;


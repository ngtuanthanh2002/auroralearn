BEGIN;

-- Running upgrade 0008 -> 0009

CREATE TABLE core_piano_chat_messages (
    id SERIAL NOT NULL, 
    session_id VARCHAR NOT NULL, 
    user_id INTEGER, 
    ip VARCHAR, 
    role VARCHAR NOT NULL, 
    content VARCHAR NOT NULL, 
    page_path VARCHAR, 
    tokens_in INTEGER, 
    tokens_out INTEGER, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id)
);

CREATE INDEX ix_core_piano_chat_messages_created ON core_piano_chat_messages (created_at);

CREATE INDEX ix_core_piano_chat_messages_ip_created ON core_piano_chat_messages (ip, created_at);

CREATE INDEX ix_core_piano_chat_messages_session_created ON core_piano_chat_messages (session_id, created_at);

CREATE INDEX ix_core_piano_chat_messages_user_created ON core_piano_chat_messages (user_id, created_at);

ALTER TABLE "core_piano_chat_messages" ENABLE ROW LEVEL SECURITY;

UPDATE core_piano_alembic_version SET version_num='0009' WHERE core_piano_alembic_version.version_num = '0008';

COMMIT;


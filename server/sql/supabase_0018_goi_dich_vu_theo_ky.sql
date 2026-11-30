BEGIN;

-- Running upgrade 0017 -> 0018

CREATE TABLE core_piano_plan_periods (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    kind VARCHAR NOT NULL, 
    plan_code VARCHAR NOT NULL, 
    source VARCHAR NOT NULL, 
    payment_id VARCHAR, 
    starts_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    ends_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    upload_quota INTEGER NOT NULL, 
    chat_quota INTEGER NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(payment_id) REFERENCES core_piano_payments (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id)
);

CREATE INDEX ix_core_piano_plan_periods_ends ON core_piano_plan_periods (ends_at);

CREATE INDEX ix_core_piano_plan_periods_payment ON core_piano_plan_periods (payment_id);

CREATE INDEX ix_core_piano_plan_periods_user_ends ON core_piano_plan_periods (user_id, ends_at);

ALTER TABLE core_piano_chat_messages ADD COLUMN period_id INTEGER;

CREATE INDEX ix_core_piano_chat_messages_period ON core_piano_chat_messages (period_id);

ALTER TABLE core_piano_chat_messages ADD CONSTRAINT fk_core_piano_chat_messages_period FOREIGN KEY(period_id) REFERENCES core_piano_plan_periods (id);

ALTER TABLE core_piano_jobs ADD COLUMN period_id INTEGER;

ALTER TABLE core_piano_jobs ADD COLUMN org_id VARCHAR;

CREATE INDEX ix_core_piano_jobs_org_created ON core_piano_jobs (org_id, created_at);

CREATE INDEX ix_core_piano_jobs_period ON core_piano_jobs (period_id);

ALTER TABLE core_piano_jobs ADD CONSTRAINT fk_core_piano_jobs_org FOREIGN KEY(org_id) REFERENCES core_piano_orgs (id);

ALTER TABLE core_piano_jobs ADD CONSTRAINT fk_core_piano_jobs_period FOREIGN KEY(period_id) REFERENCES core_piano_plan_periods (id);

ALTER TABLE core_piano_orgs ADD COLUMN upload_quota_monthly INTEGER DEFAULT '50' NOT NULL;

ALTER TABLE core_piano_songs ADD COLUMN pack_period_id INTEGER;

CREATE INDEX ix_core_piano_songs_pack_period ON core_piano_songs (pack_period_id);

ALTER TABLE core_piano_songs ADD CONSTRAINT fk_core_piano_songs_pack_period FOREIGN KEY(pack_period_id) REFERENCES core_piano_plan_periods (id);

ALTER TABLE core_piano_users ADD COLUMN practice_reminders BOOLEAN DEFAULT true NOT NULL;

ALTER TABLE core_piano_users ADD COLUMN practice_reminded_at TIMESTAMP WITHOUT TIME ZONE;

ALTER TABLE "core_piano_plan_periods" ENABLE ROW LEVEL SECURITY;

INSERT INTO core_piano_plan_periods (user_id, kind, plan_code, source, starts_at, ends_at, upload_quota, chat_quota, created_at) SELECT user_id, 'premium', plan_code, 'migrated', started_at, expires_at, CASE plan_code WHEN 'premium_6m' THEN 100 WHEN 'premium_12m' THEN 250 ELSE 15 END, CASE plan_code WHEN 'premium_6m' THEN 650 WHEN 'premium_12m' THEN 1300 ELSE 100 END, (now() AT TIME ZONE 'utc') FROM core_piano_subscriptions WHERE expires_at > (now() AT TIME ZONE 'utc');

UPDATE core_piano_alembic_version SET version_num='0018' WHERE core_piano_alembic_version.version_num = '0017';

COMMIT;


BEGIN;

-- Running upgrade 0003 -> 0004

CREATE TABLE core_piano_orgs (
    id VARCHAR NOT NULL, 
    name VARCHAR NOT NULL, 
    contact_email VARCHAR, 
    plan_code VARCHAR NOT NULL, 
    seat_limit INTEGER NOT NULL, 
    term_start TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    term_end TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    note VARCHAR, 
    created_by INTEGER, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(created_by) REFERENCES core_piano_users (id)
);

CREATE INDEX ix_core_piano_orgs_created ON core_piano_orgs (created_at);

CREATE INDEX ix_core_piano_orgs_created_by ON core_piano_orgs (created_by);

CREATE TABLE core_piano_payments (
    id VARCHAR NOT NULL, 
    order_code INTEGER NOT NULL, 
    user_id INTEGER NOT NULL, 
    plan_code VARCHAR NOT NULL, 
    amount INTEGER NOT NULL, 
    status VARCHAR NOT NULL, 
    description VARCHAR NOT NULL, 
    checkout_url VARCHAR, 
    payment_link_id VARCHAR, 
    reference VARCHAR, 
    paid_at TIMESTAMP WITHOUT TIME ZONE, 
    raw JSONB NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id), 
    CONSTRAINT uq_core_piano_payments_order_code UNIQUE (order_code)
);

CREATE INDEX ix_core_piano_payments_status_created ON core_piano_payments (status, created_at);

CREATE INDEX ix_core_piano_payments_user_created ON core_piano_payments (user_id, created_at);

CREATE TABLE core_piano_subscriptions (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    plan VARCHAR NOT NULL, 
    plan_code VARCHAR NOT NULL, 
    source VARCHAR NOT NULL, 
    started_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id), 
    CONSTRAINT uq_core_piano_subscriptions_user UNIQUE (user_id)
);

CREATE INDEX ix_core_piano_subscriptions_expires ON core_piano_subscriptions (expires_at);

CREATE TABLE core_piano_classes (
    id VARCHAR NOT NULL, 
    org_id VARCHAR NOT NULL, 
    teacher_id INTEGER NOT NULL, 
    name VARCHAR NOT NULL, 
    description VARCHAR, 
    join_code VARCHAR NOT NULL, 
    archived BOOLEAN NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(org_id) REFERENCES core_piano_orgs (id), 
    FOREIGN KEY(teacher_id) REFERENCES core_piano_users (id), 
    CONSTRAINT uq_core_piano_classes_join_code UNIQUE (join_code)
);

CREATE INDEX ix_core_piano_classes_org_created ON core_piano_classes (org_id, created_at);

CREATE INDEX ix_core_piano_classes_teacher_created ON core_piano_classes (teacher_id, created_at);

CREATE TABLE core_piano_org_members (
    id SERIAL NOT NULL, 
    org_id VARCHAR NOT NULL, 
    user_id INTEGER NOT NULL, 
    role VARCHAR NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(org_id) REFERENCES core_piano_orgs (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id), 
    CONSTRAINT uq_core_piano_org_members_org_user UNIQUE (org_id, user_id)
);

CREATE INDEX ix_core_piano_org_members_user ON core_piano_org_members (user_id);

CREATE TABLE core_piano_assignments (
    id VARCHAR NOT NULL, 
    class_id VARCHAR NOT NULL, 
    song_id VARCHAR NOT NULL, 
    title VARCHAR NOT NULL, 
    instructions VARCHAR, 
    difficulty VARCHAR NOT NULL, 
    hand VARCHAR NOT NULL, 
    target_score FLOAT NOT NULL, 
    min_tempo FLOAT NOT NULL, 
    due_at TIMESTAMP WITHOUT TIME ZONE, 
    archived BOOLEAN NOT NULL, 
    created_by INTEGER NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(class_id) REFERENCES core_piano_classes (id), 
    FOREIGN KEY(created_by) REFERENCES core_piano_users (id), 
    FOREIGN KEY(song_id) REFERENCES core_piano_songs (id)
);

CREATE INDEX ix_core_piano_assignments_class_due ON core_piano_assignments (class_id, due_at);

CREATE INDEX ix_core_piano_assignments_created_by ON core_piano_assignments (created_by);

CREATE INDEX ix_core_piano_assignments_song ON core_piano_assignments (song_id);

CREATE TABLE core_piano_class_members (
    id SERIAL NOT NULL, 
    class_id VARCHAR NOT NULL, 
    user_id INTEGER NOT NULL, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(class_id) REFERENCES core_piano_classes (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id), 
    CONSTRAINT uq_core_piano_class_members_class_user UNIQUE (class_id, user_id)
);

CREATE INDEX ix_core_piano_class_members_user ON core_piano_class_members (user_id);

CREATE TABLE core_piano_assignment_results (
    id SERIAL NOT NULL, 
    assignment_id VARCHAR NOT NULL, 
    user_id INTEGER NOT NULL, 
    attempts INTEGER NOT NULL, 
    best_overall FLOAT NOT NULL, 
    best_session_id VARCHAR, 
    passed_at TIMESTAMP WITHOUT TIME ZONE, 
    first_attempt_at TIMESTAMP WITHOUT TIME ZONE, 
    last_attempt_at TIMESTAMP WITHOUT TIME ZONE, 
    teacher_comment VARCHAR, 
    teacher_reviewed_at TIMESTAMP WITHOUT TIME ZONE, 
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
    PRIMARY KEY (id), 
    FOREIGN KEY(assignment_id) REFERENCES core_piano_assignments (id), 
    FOREIGN KEY(best_session_id) REFERENCES core_piano_practice_sessions (id), 
    FOREIGN KEY(user_id) REFERENCES core_piano_users (id), 
    CONSTRAINT uq_core_piano_assignment_results_assignment_user UNIQUE (assignment_id, user_id)
);

CREATE INDEX ix_core_piano_assignment_results_assignment ON core_piano_assignment_results (assignment_id);

CREATE INDEX ix_core_piano_assignment_results_best_session ON core_piano_assignment_results (best_session_id);

CREATE INDEX ix_core_piano_assignment_results_user ON core_piano_assignment_results (user_id);

ALTER TABLE "core_piano_orgs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_org_members" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_classes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_class_members" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_assignments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_assignment_results" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_subscriptions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "core_piano_payments" ENABLE ROW LEVEL SECURITY;

UPDATE core_piano_alembic_version SET version_num='0004' WHERE core_piano_alembic_version.version_num = '0003';

COMMIT;


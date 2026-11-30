"""Khóa danh sách chỉ mục theo đúng các truy vấn đang chạy.

Mỗi chỉ mục dưới đây gắn với một truy vấn thật trong mã nguồn; nếu ai đó xóa hoặc đổi tên, test này báo lỗi.
Cách đối chiếu: đọc `app/routers/*`, `app/services/*` rồi liệt kê cột lọc và cột sắp xếp.
"""

from __future__ import annotations

from sqlalchemy import UniqueConstraint
from sqlmodel import SQLModel

import app.models  # noqa: F401 - nạp bảng vào metadata

# bảng -> {tên chỉ mục: (cột, ...)}; PK và unique không liệt kê ở đây.
EXPECTED: dict[str, dict[str, tuple[str, ...]]] = {
    "core_piano_users": {
        # main.ensure_demo_songs: tìm admin đầu tiên
        "ix_core_piano_users_is_admin": ("is_admin",),
    },
    "core_piano_songs": {
        # GET /songs khách: where is_public order by updated_at desc
        "ix_core_piano_songs_public_updated": ("is_public", "updated_at"),
        # GET /songs?mine=true: where owner_id order by updated_at desc
        "ix_core_piano_songs_owner_updated": ("owner_id", "updated_at"),
        # GET /songs của admin: không lọc, order by updated_at desc
        "ix_core_piano_songs_updated": ("updated_at",),
        # services/jobs.complete_job_with_song ghi song_id theo job
        "ix_core_piano_songs_job_id": ("job_id",),
    },
    "core_piano_song_versions": {
        # PUT /songs/{id}: max(version) where song_id (unique constraint đã phủ), created_by cho truy vết
        "ix_core_piano_song_versions_created_by": ("created_by",),
    },
    "core_piano_jobs": {
        # GET /jobs: where owner_id order by created_at desc
        "ix_core_piano_jobs_owner_created": ("owner_id", "created_at"),
        # dispatcher: where status in (...) order by created_at
        "ix_core_piano_jobs_status_created": ("status", "created_at"),
        # GET /jobs?all=true của admin: không lọc, order by created_at desc
        "ix_core_piano_jobs_created": ("created_at",),
        "ix_core_piano_jobs_song_id": ("song_id",),
    },
    "core_piano_practice_sessions": {
        # GET /sessions, /me/profile: where user_id order by started_at desc
        "ix_core_piano_practice_sessions_user_started": ("user_id", "started_at"),
        # GET /sessions?songId=
        "ix_core_piano_practice_sessions_user_song_started": ("user_id", "song_id", "started_at"),
        # DELETE /songs/{id}: xóa phiên tập theo bài
        "ix_core_piano_practice_sessions_song_id": ("song_id",),
    },
    "core_piano_login_attempts": {
        # rate_limit: đếm theo email+kind và theo ip+kind trong cửa sổ thời gian
        "ix_core_piano_login_attempts_email_kind_created": ("email", "kind", "created_at"),
        "ix_core_piano_login_attempts_ip_kind_created": ("ip", "kind", "created_at"),
        # dọn bản ghi cũ theo created_at
        "ix_core_piano_login_attempts_created": ("created_at",),
    },
    "core_piano_subscriptions": {
        # đối soát gói hết hạn (unique(user_id) đã phủ truy vấn theo người dùng)
        "ix_core_piano_subscriptions_expires": ("expires_at",),
    },
    "core_piano_payments": {
        # GET /billing/payments: where user_id order by created_at desc
        "ix_core_piano_payments_user_created": ("user_id", "created_at"),
        # đối soát của admin: lọc theo trạng thái, mới nhất trước
        "ix_core_piano_payments_status_created": ("status", "created_at"),
        # GET /admin/payments không lọc trạng thái
        "ix_core_piano_payments_created": ("created_at",),
    },
    "core_piano_orgs": {
        # GET /orgs của admin: không lọc, order by created_at desc
        "ix_core_piano_orgs_created": ("created_at",),
        "ix_core_piano_orgs_created_by": ("created_by",),
    },
    "core_piano_org_members": {
        # billing.active_org_membership chạy ở MỌI request: where user_id
        "ix_core_piano_org_members_user": ("user_id",),
    },
    "core_piano_classes": {
        # GET /classes: lớp tôi dạy, mới nhất trước
        "ix_core_piano_classes_teacher_created": ("teacher_id", "created_at"),
        # lớp của một trường
        "ix_core_piano_classes_org_created": ("org_id", "created_at"),
    },
    "core_piano_class_members": {
        # lớp tôi đang học; cũng dùng khi lưu buổi tập để tìm bài được giao
        "ix_core_piano_class_members_user": ("user_id",),
    },
    "core_piano_assignments": {
        # bài của một lớp, hạn gần nhất trước
        "ix_core_piano_assignments_class_due": ("class_id", "due_at"),
        # services/classes.record_practice: where song_id
        "ix_core_piano_assignments_song": ("song_id",),
        "ix_core_piano_assignments_created_by": ("created_by",),
    },
    "core_piano_auth_tokens": {
        # phát token mới thì vô hiệu hóa token cũ cùng loại của người đó
        "ix_core_piano_auth_tokens_user_kind": ("user_id", "kind"),
        # dọn token hết hạn
        "ix_core_piano_auth_tokens_expires": ("expires_at",),
    },
    "core_piano_chat_messages": {
        # nối ngữ cảnh: các lượt gần nhất của một cuộc trò chuyện
        "ix_core_piano_chat_messages_session_created": ("session_id", "created_at"),
        # đếm hạn mức mỗi ngày theo người dùng và theo IP
        "ix_core_piano_chat_messages_user_created": ("user_id", "created_at"),
        "ix_core_piano_chat_messages_ip_created": ("ip", "created_at"),
        # dọn tin nhắn cũ
        "ix_core_piano_chat_messages_created": ("created_at",),
    },
    "core_piano_assignment_results": {
        # bảng theo dõi của giáo viên
        "ix_core_piano_assignment_results_assignment": ("assignment_id",),
        # bài của tôi
        "ix_core_piano_assignment_results_user": ("user_id",),
        # xóa bài hát kéo theo xóa buổi tập
        "ix_core_piano_assignment_results_best_session": ("best_session_id",),
    },
    "core_piano_game_scores": {
        # GET /game/leaderboard/{song}: where song_id, difficulty -> max(score) group by user_id
        "ix_core_piano_game_scores_song_diff_score": ("song_id", "difficulty", "score"),
        # điểm tốt nhất của người xem theo từng bài (GET /game/songs), xóa bài kéo theo xóa điểm
        "ix_core_piano_game_scores_user_song": ("user_id", "song_id"),
    },
    "core_piano_game_attempts": {
        # xóa bài kéo theo xóa lượt chơi; unique(user_id, song_id, attempt_no) đã phủ truy vấn đếm lượt
        "ix_core_piano_game_attempts_song": ("song_id",),
        # join lượt chơi với điểm
        "ix_core_piano_game_attempts_score": ("score_id",),
    },
}


def test_moi_truy_van_deu_co_index():
    tables = SQLModel.metadata.tables
    for table_name, expected in EXPECTED.items():
        assert table_name in tables, f"thiếu bảng {table_name}"
        thuc_te = {ix.name: tuple(c.name for c in ix.columns) for ix in tables[table_name].indexes}
        for name, cols in expected.items():
            assert name in thuc_te, f"{table_name}: thiếu chỉ mục {name} ({', '.join(cols)})"
            assert thuc_te[name] == cols, f"{table_name}.{name}: cột {thuc_te[name]} khác mong đợi {cols}"


def test_khoa_ngoai_deu_duoc_index_hoac_la_khoa_chinh():
    """Mọi khóa ngoại phải nằm trong ít nhất một chỉ mục (cột đầu) để join và xóa liên đới không quét bảng."""
    tables = SQLModel.metadata.tables
    for name, table in tables.items():
        # Ràng buộc duy nhất cũng sinh ra chỉ mục trên PostgreSQL -> tính là đã có chỉ mục.
        dau_unique = {
            list(c.columns.keys())[0]
            for c in table.constraints
            if isinstance(c, UniqueConstraint) and c.columns.keys()
        }
        dau_index = {list(ix.columns.keys())[0] for ix in table.indexes if ix.columns.keys()}
        for fk in table.foreign_keys:
            col = fk.parent.name
            assert col in dau_index or col in dau_unique, (
                f"{name}.{col} là khóa ngoại nhưng không có chỉ mục bắt đầu bằng cột này"
            )

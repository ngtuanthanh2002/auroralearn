"""Bảng CSDL (SQLModel). Thời gian lưu dạng UTC naive (SQLite không lưu múi giờ).

Quy ước (user yêu cầu): mọi bảng có tiền tố `core_piano_`, tên index/constraint cũng mang tiền tố để không đụng
bảng của hệ thống khác trong cùng database Supabase. Cột JSON dùng JSONB trên PostgreSQL, JSON trên SQLite.
Index được chọn theo đúng các truy vấn trong routers/services (ghi chú cạnh từng index).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import JSON, BigInteger, Index, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Column, Field, SQLModel

TABLE_PREFIX = "core_piano_"

JsonType = JSON().with_variant(JSONB(), "postgresql")


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def new_id() -> str:
    return uuid.uuid4().hex


def to_utc_naive(dt: datetime) -> datetime:
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def iso_utc(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")


class User(SQLModel, table=True):
    __tablename__ = "core_piano_users"
    __table_args__ = (
        UniqueConstraint("email", name="uq_core_piano_users_email"),
        # Biệt danh trên bảng xếp hạng mini game: duy nhất (NULL thì nhiều người cùng để trống được).
        UniqueConstraint("nickname", name="uq_core_piano_users_nickname"),
        # Đăng nhập Google: mã tài khoản Google (claim `sub`) -> người dùng; NULL với tài khoản chưa liên kết.
        UniqueConstraint("google_sub", name="uq_core_piano_users_google_sub"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    email: str  # đăng nhập: WHERE email = ? (unique constraint đã tạo index)
    password_hash: str
    # Tên hiện trên bảng xếp hạng mini game (khách 2026-11-07). Không hiện email công khai nên bắt buộc đặt trước khi
    # ghi điểm. Để trống với người chưa chơi game.
    nickname: Optional[str] = Field(default=None)
    # Claim `sub` của Google (định danh bền; Google khuyên dùng `sub`, không dùng email làm khóa).
    google_sub: Optional[str] = Field(default=None)
    # Tìm admin đầu tiên khi khởi động (nạp bài demo) - bảng nhỏ nhưng index này rẻ và tránh quét bảng.
    is_admin: bool = Field(default=False, index=True)
    # Tăng lên khi đổi mật khẩu -> mọi token phát trước đó hết hiệu lực (JWT không thu hồi được từng cái).
    token_version: int = Field(default=0, nullable=False)
    # Đã bấm liên kết trong thư xác minh chưa. Hiện chỉ để hiển thị và nhắc nhở, KHÔNG chặn đăng nhập.
    email_verified: bool = Field(default=False, nullable=False)
    # Email nhắc luyện tập của gói Premium (khách 2026-11-19). Người dùng tắt được ở trang Tiến độ.
    practice_reminders: bool = Field(default=True, nullable=False, sa_column_kwargs={"server_default": text("true")})
    practice_reminded_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=utcnow)


class SongRecord(SQLModel, table=True):
    __tablename__ = "core_piano_songs"
    __table_args__ = (
        # GET /songs: bài public / bài của tôi, sắp theo updated_at DESC
        Index("ix_core_piano_songs_public_updated", "is_public", "updated_at"),
        Index("ix_core_piano_songs_owner_updated", "owner_id", "updated_at"),
        # GET /songs của admin (không lọc) và mọi truy vấn chỉ sắp theo updated_at DESC
        Index("ix_core_piano_songs_updated", "updated_at"),
        # Trang kiểm duyệt của admin: bài đang chờ duyệt công khai, cũ trước
        Index("ix_core_piano_songs_publish_state_requested", "publish_state", "publish_requested_at"),
        # Khóa ngoại tới kỳ Pay-per-song (khóa ngoại nào cũng phải có index, xem tests/test_indexes.py)
        Index("ix_core_piano_songs_pack_period", "pack_period_id"),
    )

    id: str = Field(primary_key=True)
    owner_id: int = Field(foreign_key="core_piano_users.id")
    title: str
    artist: Optional[str] = None
    source: str
    duration_sec: float = 0.0
    bpm: float = 120.0
    key: Optional[str] = None
    # is_public là cờ HIỆU LỰC (thư viện chung lọc theo cột này); publish_state ghi quy trình duyệt:
    #   private: riêng tư | pending: chủ bài đề nghị công khai, chờ admin duyệt | public: đã duyệt
    #   rejected: admin từ chối (xem moderation_note) | removed: gỡ do báo vi phạm bản quyền, không đề nghị lại được
    # Người dùng thường KHÔNG tự công khai được (giảm rủi ro bản quyền, khách yêu cầu 2026-09-19).
    is_public: bool = False
    publish_state: str = Field(default="private", sa_column_kwargs={"server_default": "private"})
    publish_requested_at: Optional[datetime] = None
    moderation_note: Optional[str] = None
    # Thời điểm người tải lên xác nhận có quyền sử dụng bản nhạc (ô cam kết ở trang Thêm bài hát)
    rights_confirmed_at: Optional[datetime] = None
    # Song JSON đầy đủ (schemaVersion 1). Luôn gán dict mới khi sửa (cột JSON không theo dõi thay đổi tại chỗ).
    data: dict[str, Any] = Field(sa_column=Column(JsonType, nullable=False))
    # Ảnh xem trước cho thư viện (khách yêu cầu 2026-10-22 "có thêm hình của bài hát"): vài chục nốt đầu bài, đủ để web
    # vẽ piano-roll thu nhỏ mà GET /songs không phải nạp cột `data`. Tính ở services/songs.build_preview khi lưu bài;
    # bài cũ (NULL) được tính bù một lần khi liệt kê.
    preview: Optional[dict[str, Any]] = Field(default=None, sa_column=Column(JsonType, nullable=True))
    # Ảnh bìa người dùng tự tải (thư viện hiện ảnh này thay cho hình nốt). Khóa lưu trữ nằm trong `songs/{id}/` nên
    # xóa bài là xóa luôn ảnh; tên file có chuỗi ngẫu nhiên nên đổi ảnh là đổi URL (trình duyệt không giữ ảnh cũ).
    cover_key: Optional[str] = None
    # Khóa trong Storage của file gốc từ Kaggle (nếu có). Bị xóa khi người dùng sửa bài.
    midi_key: Optional[str] = None
    musicxml_key: Optional[str] = None
    analysis_log_key: Optional[str] = None
    job_id: Optional[str] = Field(default=None, index=True)
    # Bài phân tích bằng lượt của gói Pay-per-song (khách 2026-11-19): hết kỳ thì bài khóa luyện tập nhưng vẫn nằm trong
    # thư viện, mở lại khi chủ bài có Premium hoặc Education. NULL với mọi bài khác.
    pack_period_id: Optional[int] = Field(default=None, foreign_key="core_piano_plan_periods.id")
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class SongVersion(SQLModel, table=True):
    __tablename__ = "core_piano_song_versions"
    __table_args__ = (
        # đếm/tra phiên bản theo bài; mỗi (bài, số phiên bản) là duy nhất
        UniqueConstraint("song_id", "version", name="uq_core_piano_song_versions_song_version"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    song_id: str = Field(foreign_key="core_piano_songs.id")
    version: int
    data: dict[str, Any] = Field(sa_column=Column(JsonType, nullable=False))
    created_by: Optional[int] = Field(default=None, foreign_key="core_piano_users.id", index=True)
    created_at: datetime = Field(default_factory=utcnow)


JOB_STATUSES = ("queued", "uploading", "running", "downloading", "succeeded", "failed")


class Job(SQLModel, table=True):
    __tablename__ = "core_piano_jobs"
    __table_args__ = (
        # GET /jobs của tôi, sắp theo created_at DESC
        Index("ix_core_piano_jobs_owner_created", "owner_id", "created_at"),
        # GET /jobs?all=true của admin: không lọc, chỉ sắp theo created_at DESC
        Index("ix_core_piano_jobs_created", "created_at"),
        # worker lấy job theo trạng thái, cũ trước
        Index("ix_core_piano_jobs_status_created", "status", "created_at"),
        # Đếm lượt đã dùng của một kỳ gói (Premium / Pay-per-song)
        Index("ix_core_piano_jobs_period", "period_id"),
        # Đếm lượt tháng này của một trung tâm (Education)
        Index("ix_core_piano_jobs_org_created", "org_id", "created_at"),
    )

    id: str = Field(default_factory=new_id, primary_key=True)
    owner_id: int = Field(foreign_key="core_piano_users.id")
    title: str
    artist: Optional[str] = None
    # "audio": phân tích file âm thanh; "omr": đọc ảnh sheet (input là zip các trang)
    kind: str = Field(default="audio", sa_column_kwargs={"server_default": "audio"})
    status: str = Field(default="queued")
    message: Optional[str] = None
    error: Optional[str] = None
    input_key: str
    input_ext: str
    input_duration_sec: Optional[float] = None
    # Cam kết quyền sử dụng lúc gửi; chuyển sang bài hát khi job xong
    rights_confirmed_at: Optional[datetime] = None
    song_id: Optional[str] = Field(default=None, index=True)
    timings: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JsonType, nullable=False))
    dispatcher: str = "manual"
    attempt: int = 0
    kaggle_dataset: Optional[str] = None
    # Lượt này trừ vào đâu (xem services/billing.charge_upload): kỳ gói cá nhân, hoặc trung tâm của giáo viên. Cả hai
    # NULL: admin (không giới hạn) hoặc job tạo trước migration 0018. Job "failed" không tính lượt.
    period_id: Optional[int] = Field(default=None, foreign_key="core_piano_plan_periods.id")
    org_id: Optional[str] = Field(default=None, foreign_key="core_piano_orgs.id")
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    started_at: Optional[datetime] = None
    finished_at: Optional[datetime] = None


class PracticeSession(SQLModel, table=True):
    __tablename__ = "core_piano_practice_sessions"
    __table_args__ = (
        # GET /sessions (của tôi, mới nhất trước), /me/profile, /me/recommendations
        Index("ix_core_piano_practice_sessions_user_started", "user_id", "started_at"),
        # GET /sessions?songId=
        Index("ix_core_piano_practice_sessions_user_song_started", "user_id", "song_id", "started_at"),
    )

    id: str = Field(default_factory=new_id, primary_key=True)
    user_id: int = Field(foreign_key="core_piano_users.id")
    # xoá bài: DELETE WHERE song_id = ?
    song_id: str = Field(foreign_key="core_piano_songs.id", index=True)
    difficulty: str
    mode: str
    tempo_factor: float
    hand: str
    input_source: str
    started_at: datetime
    duration_sec: float
    range_start: float
    range_end: float
    overall: float
    note_accuracy: float
    precision: float
    f1: float
    timing: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JsonType, nullable=False))
    note_events: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JsonType, nullable=False))
    created_at: datetime = Field(default_factory=utcnow)


class LoginAttempt(SQLModel, table=True):
    """Nhật ký đăng nhập/đăng ký để giới hạn số lần sai (chống dò mật khẩu)."""

    __tablename__ = "core_piano_login_attempts"
    __table_args__ = (
        # đếm lần sai theo email trong cửa sổ thời gian
        Index("ix_core_piano_login_attempts_email_kind_created", "email", "kind", "created_at"),
        # đếm lần sai / lần đăng ký theo IP trong cửa sổ thời gian
        Index("ix_core_piano_login_attempts_ip_kind_created", "ip", "kind", "created_at"),
        # dọn bản ghi cũ
        Index("ix_core_piano_login_attempts_created", "created_at"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    kind: str  # "login" | "register"
    email: str
    ip: str
    success: bool
    created_at: datetime = Field(default_factory=utcnow)


# ---------------------------------------------------------------------------
# Gói cước cá nhân + thanh toán PayOS
# ---------------------------------------------------------------------------

# Mã gói: xem app/services/billing.py (giá do khách chốt 2026-09-15).
PLAN_CODES = ("premium_1m", "premium_6m", "premium_12m")
PAYMENT_STATUSES = ("pending", "paid", "cancelled", "expired", "failed")


class Subscription(SQLModel, table=True):
    """Gói cá nhân đang hiệu lực của một người dùng (mỗi người tối đa một dòng).

    Lịch sử mua nằm ở bảng thanh toán; bảng này chỉ giữ trạng thái hiện tại để tra nhanh khi
    kiểm tra quyền ở mọi request.
    """

    __tablename__ = "core_piano_subscriptions"
    __table_args__ = (
        UniqueConstraint("user_id", name="uq_core_piano_subscriptions_user"),
        # Dọn/đối soát gói hết hạn quét theo expires_at.
        Index("ix_core_piano_subscriptions_expires", "expires_at"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="core_piano_users.id")
    plan: str = Field(default="premium")  # hiện chỉ có "premium"
    plan_code: str  # premium_1m | premium_6m | premium_12m
    # "payos": người dùng tự trả; "manual": admin cấp tay (đền bù, tặng, dùng thử).
    source: str = Field(default="payos")
    started_at: datetime = Field(default_factory=utcnow)
    expires_at: datetime
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


PERIOD_KINDS = ("premium", "song_pack")


class PlanPeriod(SQLModel, table=True):
    """Một kỳ của gói trả phí cá nhân, mỗi lần mua (hoặc admin cấp) là một dòng (khách 2026-11-19).

    Hạn mức tính theo KỲ, không cấp lại hằng tháng: lượt chưa dùng hết hạn cùng kỳ, không chuyển sang kỳ sau.
    - premium: các kỳ nối đuôi nhau (mua khi còn hạn thì kỳ mới bắt đầu lúc kỳ cũ hết), tại mỗi thời điểm có tối đa
      một kỳ đang chạy. `Subscription` vẫn giữ ngày hết hạn của kỳ cuối để tra nhanh.
    - song_pack (Pay-per-song): mỗi lần mua một kỳ độc lập bắt đầu ngay, nhiều kỳ có thể chạy cùng lúc.
    """

    __tablename__ = "core_piano_plan_periods"
    __table_args__ = (
        # Kỳ đang chạy / kỳ cuối của một người
        Index("ix_core_piano_plan_periods_user_ends", "user_id", "ends_at"),
        # Email nhắc luyện tập: quét các kỳ Premium còn hạn
        Index("ix_core_piano_plan_periods_ends", "ends_at"),
        Index("ix_core_piano_plan_periods_payment", "payment_id"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="core_piano_users.id")
    kind: str  # premium | song_pack
    plan_code: str
    # payos | manual (admin cấp) | migrated (gói mua trước khi có bảng này)
    source: str = Field(default="payos")
    payment_id: Optional[str] = Field(default=None, foreign_key="core_piano_payments.id")
    starts_at: datetime
    ends_at: datetime
    upload_quota: int = 0
    chat_quota: int = 0
    created_at: datetime = Field(default_factory=utcnow)


class Payment(SQLModel, table=True):
    """Một lần tạo link thanh toán PayOS. `order_code` là số nguyên PayOS yêu cầu, dùng để đối soát."""

    __tablename__ = "core_piano_payments"
    __table_args__ = (
        UniqueConstraint("order_code", name="uq_core_piano_payments_order_code"),
        # GET /billing/payments: của tôi, mới nhất trước
        Index("ix_core_piano_payments_user_created", "user_id", "created_at"),
        # Đối soát của admin: lọc theo trạng thái, mới nhất trước
        Index("ix_core_piano_payments_status_created", "status", "created_at"),
        # GET /admin/payments không lọc trạng thái: chỉ sắp theo created_at DESC
        Index("ix_core_piano_payments_created", "created_at"),
    )

    id: str = Field(default_factory=new_id, primary_key=True)
    # BIGINT: mã đơn là mốc thời gian mili giây (13 chữ số), vượt INTEGER 32 bit của Postgres. SQLite không phân
    # biệt nên test không bắt được; production trả 500 ở mọi lần tạo đơn cho tới migration 0010 (2026-10-04).
    order_code: int = Field(sa_type=BigInteger)
    user_id: int = Field(foreign_key="core_piano_users.id")
    plan_code: str
    amount: int  # đồng, số nguyên (PayOS không nhận số lẻ)
    status: str = Field(default="pending")
    description: str = ""
    checkout_url: Optional[str] = None
    payment_link_id: Optional[str] = None
    # Mã giao dịch ngân hàng PayOS trả về khi đã nhận tiền.
    reference: Optional[str] = None
    paid_at: Optional[datetime] = None
    # Nguyên văn `data` của webhook / API PayOS để đối soát khi có tranh chấp.
    raw: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JsonType, nullable=False))
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


# ---------------------------------------------------------------------------
# Trường học (B2B): tổ chức, lớp, bài giao
# ---------------------------------------------------------------------------

ORG_ROLES = ("owner", "teacher", "student")


class Org(SQLModel, table=True):
    """Một trường hoặc đơn vị mua gói Education theo kì. Chỉ admin hệ thống tạo được."""

    __tablename__ = "core_piano_orgs"
    __table_args__ = (
        # Danh sách tổ chức của admin, mới nhất trước
        Index("ix_core_piano_orgs_created", "created_at"),
        # Truy vết người tạo (khóa ngoại nào cũng phải có index, xem tests/test_indexes.py)
        Index("ix_core_piano_orgs_created_by", "created_by"),
    )

    id: str = Field(default_factory=new_id, primary_key=True)
    name: str
    contact_email: Optional[str] = None
    plan_code: str = Field(default="education_term")
    # Số tài khoản tối đa (giáo viên + học sinh). 0 = không giới hạn.
    seat_limit: int = 0
    # Gói B2B (khách chốt 2026-11-17): tối đa 5 giáo viên mỗi gói, mỗi giáo viên tối đa 20 học sinh (đếm học sinh
    # KHÁC NHAU trên mọi lớp chưa lưu trữ của giáo viên đó trong trường). 0 = không giới hạn. Xem services/classes.py.
    teacher_limit: int = Field(default=5, sa_column_kwargs={"server_default": "5"})
    students_per_teacher: int = Field(default=20, sa_column_kwargs={"server_default": "20"})
    # Lượt phân tích bài bằng AI mỗi tháng dương lịch, dùng chung cho mọi giáo viên của trung tâm (khách 2026-11-19:
    # 50). Học sinh không có lượt riêng. Không cộng dồn sang tháng sau. 0 = không giới hạn.
    upload_quota_monthly: int = Field(default=50, sa_column_kwargs={"server_default": "50"})
    term_start: datetime = Field(default_factory=utcnow)
    term_end: datetime
    note: Optional[str] = None
    created_by: Optional[int] = Field(default=None, foreign_key="core_piano_users.id")
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class OrgMember(SQLModel, table=True):
    __tablename__ = "core_piano_org_members"
    __table_args__ = (
        UniqueConstraint("org_id", "user_id", name="uq_core_piano_org_members_org_user"),
        # Quyền của tôi: WHERE user_id = ? (mỗi request kiểm tra gói)
        Index("ix_core_piano_org_members_user", "user_id"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    org_id: str = Field(foreign_key="core_piano_orgs.id")
    user_id: int = Field(foreign_key="core_piano_users.id")
    role: str = Field(default="student")  # owner | teacher | student
    created_at: datetime = Field(default_factory=utcnow)


class ClassRoom(SQLModel, table=True):
    """Lớp học do một giáo viên phụ trách. Tên lớp Python là ClassRoom vì `class` là từ khóa."""

    __tablename__ = "core_piano_classes"
    __table_args__ = (
        UniqueConstraint("join_code", name="uq_core_piano_classes_join_code"),
        # Lớp tôi dạy: WHERE teacher_id = ? ORDER BY created_at DESC
        Index("ix_core_piano_classes_teacher_created", "teacher_id", "created_at"),
        # Lớp của trường: WHERE org_id = ? ORDER BY created_at DESC
        Index("ix_core_piano_classes_org_created", "org_id", "created_at"),
    )

    id: str = Field(default_factory=new_id, primary_key=True)
    org_id: str = Field(foreign_key="core_piano_orgs.id")
    teacher_id: int = Field(foreign_key="core_piano_users.id")
    name: str
    description: Optional[str] = None
    # Mã học sinh nhập để vào lớp (chữ in hoa + số, xem services/classes.py).
    join_code: str
    archived: bool = False
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class ClassMember(SQLModel, table=True):
    __tablename__ = "core_piano_class_members"
    __table_args__ = (
        UniqueConstraint("class_id", "user_id", name="uq_core_piano_class_members_class_user"),
        # Lớp tôi đang học: WHERE user_id = ?
        Index("ix_core_piano_class_members_user", "user_id"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    class_id: str = Field(foreign_key="core_piano_classes.id")
    user_id: int = Field(foreign_key="core_piano_users.id")
    created_at: datetime = Field(default_factory=utcnow)


class Assignment(SQLModel, table=True):
    """Bài giáo viên giao cho lớp, kèm điều kiện đạt (điểm tối thiểu, tốc độ tối thiểu, độ khó)."""

    __tablename__ = "core_piano_assignments"
    __table_args__ = (
        # Bài của một lớp, hạn gần nhất trước
        Index("ix_core_piano_assignments_class_due", "class_id", "due_at"),
        # Khi lưu buổi tập: tìm bài đang giao cho bài hát này
        Index("ix_core_piano_assignments_song", "song_id"),
        # Truy vết giáo viên đã giao bài
        Index("ix_core_piano_assignments_created_by", "created_by"),
    )

    id: str = Field(default_factory=new_id, primary_key=True)
    class_id: str = Field(foreign_key="core_piano_classes.id")
    song_id: str = Field(foreign_key="core_piano_songs.id")
    title: str
    instructions: Optional[str] = None
    difficulty: str = Field(default="easy")  # easy | normal | hard
    hand: str = Field(default="both")  # both | left | right
    # Điều kiện đạt - giá trị khởi điểm, giáo viên chỉnh được từng bài.
    target_score: float = Field(default=80.0)
    min_tempo: float = Field(default=0.8)
    due_at: Optional[datetime] = None
    archived: bool = False
    created_by: int = Field(foreign_key="core_piano_users.id")
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class AssignmentResult(SQLModel, table=True):
    """Kết quả của một học sinh với một bài giao. Cập nhật tự động mỗi khi lưu buổi tập khớp bài."""

    __tablename__ = "core_piano_assignment_results"
    __table_args__ = (
        UniqueConstraint("assignment_id", "user_id", name="uq_core_piano_assignment_results_assignment_user"),
        # Bảng theo dõi của giáo viên: WHERE assignment_id = ?
        Index("ix_core_piano_assignment_results_assignment", "assignment_id"),
        # Bài của tôi: WHERE user_id = ?
        Index("ix_core_piano_assignment_results_user", "user_id"),
        # Xóa bài hát -> xóa buổi tập: tìm kết quả đang trỏ tới buổi tập bị xóa
        Index("ix_core_piano_assignment_results_best_session", "best_session_id"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    assignment_id: str = Field(foreign_key="core_piano_assignments.id")
    user_id: int = Field(foreign_key="core_piano_users.id")
    attempts: int = 0
    best_overall: float = 0.0
    best_session_id: Optional[str] = Field(default=None, foreign_key="core_piano_practice_sessions.id")
    # Buổi tập đạt đủ điều kiện đầu tiên (null = chưa đạt).
    passed_at: Optional[datetime] = None
    first_attempt_at: Optional[datetime] = None
    last_attempt_at: Optional[datetime] = None
    teacher_comment: Optional[str] = None
    teacher_reviewed_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


# ---------------------------------------------------------------------------
# Token gửi qua email (đặt lại mật khẩu, xác minh email)
# ---------------------------------------------------------------------------

AUTH_TOKEN_KINDS = ("reset", "verify")


class AuthToken(SQLModel, table=True):
    """Token một lần dùng, gửi qua email.

    Chỉ lưu BĂM SHA-256 của token, không lưu token gốc: người đọc được cơ sở dữ liệu cũng không
    đặt lại được mật khẩu của ai. Token gốc chỉ nằm trong liên kết gửi tới hộp thư người dùng.
    """

    __tablename__ = "core_piano_auth_tokens"
    __table_args__ = (
        UniqueConstraint("token_hash", name="uq_core_piano_auth_tokens_hash"),
        # Vô hiệu hóa các token cũ cùng loại của một người khi phát token mới
        Index("ix_core_piano_auth_tokens_user_kind", "user_id", "kind"),
        # Dọn token hết hạn
        Index("ix_core_piano_auth_tokens_expires", "expires_at"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="core_piano_users.id")
    kind: str  # reset | verify
    token_hash: str
    expires_at: datetime
    used_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=utcnow)


# ---------------------------------------------------------------------------
# Báo vi phạm bản quyền
# ---------------------------------------------------------------------------

COPYRIGHT_REPORT_STATUSES = ("open", "removed", "deleted", "rejected")


class CopyrightReport(SQLModel, table=True):
    """Báo cáo vi phạm bản quyền cho một bài trong thư viện chung (ai cũng gửi được, kể cả chưa đăng nhập).

    Giữ lại cả khi bài đã bị xóa (song_id về NULL, còn tên bài chụp lại lúc báo) để tra cứu về sau.
    """

    __tablename__ = "core_piano_copyright_reports"
    __table_args__ = (
        # Trang kiểm duyệt: báo cáo đang mở, cũ trước
        Index("ix_core_piano_copyright_reports_status_created", "status", "created_at"),
        Index("ix_core_piano_copyright_reports_song", "song_id"),
        Index("ix_core_piano_copyright_reports_reporter", "reporter_id"),
        Index("ix_core_piano_copyright_reports_resolved_by", "resolved_by"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    song_id: Optional[str] = Field(default=None, foreign_key="core_piano_songs.id")
    song_title: str
    reporter_id: Optional[int] = Field(default=None, foreign_key="core_piano_users.id")
    name: str
    email: str
    reason: str
    evidence_url: Optional[str] = None
    status: str = Field(default="open")  # open | removed | deleted | rejected
    resolution_note: Optional[str] = None
    resolved_by: Optional[int] = Field(default=None, foreign_key="core_piano_users.id")
    resolved_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=utcnow)


# ---------------------------------------------------------------------------
# Trợ lý trả lời người dùng (chatbot)
# ---------------------------------------------------------------------------


class ChatMessage(SQLModel, table=True):
    """Một lượt hỏi hoặc trả lời của trợ lý.

    Lưu lại để: (1) nối ngữ cảnh cho lượt sau mà KHÔNG tin lịch sử do trình duyệt gửi lên (chống chèn
    lời nhắc giả), (2) đếm hạn mức mỗi ngày, (3) về sau xem người dùng hay hỏi gì.

    `session_id` là chuỗi ngẫu nhiên do trình duyệt sinh (một cuộc trò chuyện). Người chưa đăng nhập
    có `user_id` rỗng và được đếm hạn mức theo `ip`.
    """

    __tablename__ = "core_piano_chat_messages"
    __table_args__ = (
        # Nối ngữ cảnh: các lượt gần nhất của một cuộc trò chuyện
        Index("ix_core_piano_chat_messages_session_created", "session_id", "created_at"),
        # Đếm hạn mức theo người dùng và theo IP trong 24 giờ
        Index("ix_core_piano_chat_messages_user_created", "user_id", "created_at"),
        Index("ix_core_piano_chat_messages_ip_created", "ip", "created_at"),
        Index("ix_core_piano_chat_messages_created", "created_at"),
        # Đếm lượt hỏi đã dùng của một kỳ Premium
        Index("ix_core_piano_chat_messages_period", "period_id"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    session_id: str
    user_id: Optional[int] = Field(default=None, foreign_key="core_piano_users.id")
    ip: Optional[str] = None
    role: str  # user | model
    content: str
    # Đường dẫn trang người dùng đang mở lúc hỏi (chỉ có ở lượt "user"), để trả lời đúng ngữ cảnh.
    page_path: Optional[str] = None
    # Token do nhà cung cấp báo về, để đối soát chi phí.
    # Câu hỏi trừ vào kỳ Premium nào. NULL: lượt dùng thử (10 lượt cả đời tài khoản), admin, hoặc tin cũ.
    period_id: Optional[int] = Field(default=None, foreign_key="core_piano_plan_periods.id")
    tokens_in: Optional[int] = None
    tokens_out: Optional[int] = None
    created_at: datetime = Field(default_factory=utcnow)


# ---------------------------------------------------------------------------
# Đánh giá trải nghiệm sau khi chơi xong một bài
# ---------------------------------------------------------------------------


class Feedback(SQLModel, table=True):
    """Người dùng chấm số sao cho trải nghiệm ngay sau khi chơi xong một bài (khách yêu cầu 2026-10-05, để có
    bằng chứng về độ hoàn thiện của sản phẩm).

    Người chưa đăng nhập cũng gửi được (`user_id` rỗng, chặn theo `ip`). `song_id` và `session_id` KHÔNG là khóa
    ngoại: xóa bài (kéo theo xóa buổi tập) vẫn giữ lại đánh giá, tên bài chụp lại ở `song_title`.
    `allow_quote`: người dùng đồng ý cho trích dẫn nhận xét (ẩn danh) làm minh chứng; mặc định không.
    """

    __tablename__ = "core_piano_feedback"
    __table_args__ = (
        # Trang quản trị: mới nhất trước, lọc theo số sao
        Index("ix_core_piano_feedback_created", "created_at"),
        Index("ix_core_piano_feedback_rating_created", "rating", "created_at"),
        Index("ix_core_piano_feedback_user_created", "user_id", "created_at"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: Optional[int] = Field(default=None, foreign_key="core_piano_users.id")
    ip: Optional[str] = None
    rating: int  # 1..5
    tags: list[str] = Field(default_factory=list, sa_column=Column(JsonType, nullable=False))
    comment: Optional[str] = None
    allow_quote: bool = False
    song_id: Optional[str] = None
    song_title: Optional[str] = None
    session_id: Optional[str] = None
    # Bối cảnh buổi chơi, để đọc đánh giá cho đúng (điểm thấp mà chấm 5 sao khác điểm cao mà chấm 1 sao).
    mode: Optional[str] = None  # play | wait
    instrument: Optional[str] = None  # piano | dan-tranh | dan-nguyet
    input_source: Optional[str] = None
    score: Optional[float] = None
    created_at: datetime = Field(default_factory=utcnow)


# ---------------------------------------------------------------------------
# Mini game mũi tên (khách yêu cầu 2026-11-06): mũi tên rơi theo giai điệu, bấm đúng lúc được điểm, có bảng xếp hạng.
# ---------------------------------------------------------------------------


class GameScore(SQLModel, table=True):
    """Một lượt chơi mini game đã được MÁY CHỦ chấm lại từ danh sách lần bấm (services/game.score_taps).

    Khách có trao thưởng cho người đứng đầu bảng, nên không tin điểm do trình duyệt gửi lên: trình duyệt gửi thời điểm
    từng lần bấm, máy chủ dựng lại chart từ bài hát và tự chấm. Mỗi lượt một dòng; bảng xếp hạng lấy dòng điểm cao
    nhất của mỗi người.
    """

    __tablename__ = "core_piano_game_scores"
    __table_args__ = (
        # GET /game/leaderboard/{song}: where song_id, difficulty -> max(score) group by user
        Index("ix_core_piano_game_scores_song_diff_score", "song_id", "difficulty", "score"),
        # Điểm tốt nhất của một người với từng bài (trang chọn bài, kiểm tra kỷ lục cá nhân)
        Index("ix_core_piano_game_scores_user_song", "user_id", "song_id"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="core_piano_users.id")
    song_id: str = Field(foreign_key="core_piano_songs.id")
    difficulty: str
    score: int
    max_combo: int
    perfect: int
    good: int
    miss: int
    # Tỉ lệ 0..1: (perfect + 0.6 * good) / tổng số mũi tên
    accuracy: float
    # Độ lệch tuyệt đối trung bình (ms) của các mũi tên trúng: tiêu chí phụ khi bằng điểm. NULL với lượt chơi trước 2026-11-09.
    mean_error_ms: Optional[float] = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow)


class GameAttempt(SQLModel, table=True):
    """Một lượt chơi mini game, ghi NGAY KHI bấm Bắt đầu (mỗi tài khoản 1 lượt, khách đổi ngày 2026-11-09).

    `score_id` trống nghĩa là lượt đã bắt đầu nhưng chưa có kết quả (đang chơi hoặc đã thoát giữa chừng).
    Ràng buộc duy nhất chặn hai yêu cầu đồng thời cùng lấy một số lượt.
    """

    __tablename__ = "core_piano_game_attempts"
    __table_args__ = (
        UniqueConstraint("user_id", "song_id", "attempt_no", name="uq_core_piano_game_attempts_user_song_no"),
        # Khóa ngoại: xóa bài kéo theo xóa lượt chơi
        Index("ix_core_piano_game_attempts_song", "song_id"),
        Index("ix_core_piano_game_attempts_score", "score_id"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="core_piano_users.id")
    song_id: str = Field(foreign_key="core_piano_songs.id")
    attempt_no: int
    score_id: Optional[int] = Field(default=None, foreign_key="core_piano_game_scores.id")
    started_at: datetime = Field(default_factory=utcnow)


class LessonProgress(SQLModel, table=True):
    """Tiến độ Học cơ bản: mỗi dòng là một bài (`lesson_id`, mã bài do web định nghĩa trong lib/lessons/basics.ts) mà
    người dùng đã hoàn thành bài tập. Khách 2026-11-22: "chia cấp độ, học xong bài 1 cái đi map lên bài 2" -> bài sau
    chỉ mở khi bài trước có dòng ở đây. Người chưa đăng nhập lưu ở trình duyệt; đăng nhập thì gộp lên máy chủ.

    `best_score` là điểm câu đố nghe nốt (0..100) nếu có; `attempts` đếm số lần hoàn thành.
    """

    __tablename__ = "core_piano_lesson_progress"
    __table_args__ = (
        # GET/POST /lessons/progress: một dòng cho mỗi (người dùng, bài); unique dẫn đầu bằng user_id nên phủ luôn FK
        UniqueConstraint("user_id", "lesson_id", name="uq_core_piano_lesson_progress_user_lesson"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="core_piano_users.id")
    lesson_id: str
    completed_at: datetime = Field(default_factory=utcnow)
    attempts: int = 1
    best_score: Optional[float] = None
    updated_at: datetime = Field(default_factory=utcnow)

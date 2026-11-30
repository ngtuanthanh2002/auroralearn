"""Gói cước, hạn mức và quyền sử dụng.

Theo file "AURORA_Cac_goi_dich_vu_cap_nhat.docx" khách gửi 2026-11-19:
- `free`: mặc định. Chỉ luyện bài có sẵn trong thư viện (0 lượt phân tích bằng AI), 10 lượt hỏi trợ lý dùng thử
  cho CẢ ĐỜI tài khoản.
- `premium` (1 / 6 / 12 tháng): hạn mức TỔNG theo kỳ (15 / 100 / 250 lượt tải bài, 100 / 650 / 1.300 lượt hỏi),
  không cấp lại hằng tháng, hết kỳ thì lượt còn lại mất.
- `song_pack` (Pay-per-song): 2 lượt tải bài trong 1 tháng, không có lượt hỏi trả phí (dùng tiếp 10 lượt dùng thử).
  Hết kỳ thì các bài phân tích bằng lượt đó khóa luyện tập nhưng vẫn nằm trong thư viện.
- `education`: thành viên một trung tâm còn hạn hợp đồng. 50 lượt tải bài mỗi tháng dương lịch cho cả trung tâm, chỉ
  giáo viên tải; không có trợ lý.

"Lượt tải bài" = một lần phân tích bằng AI (file âm thanh hoặc ảnh sheet). Chỉ job KHÔNG hỏng mới tính lượt (job đang
chạy vẫn tính, để không gửi quá hạn mức trong lúc chờ). Nhập MIDI/MusicXML không cần AI nên không tính lượt.

Người vừa thuộc trung tâm vừa có gói cá nhân giữ cả hai quyền (đề xuất được user duyệt 2026-11-19).
"""

from __future__ import annotations

import calendar
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import func, text
from sqlmodel import Session, select

from app.config import Settings
from app.models import ChatMessage, Job, Org, OrgMember, PlanPeriod, SongRecord, Subscription, User, iso_utc, utcnow

UNLIMITED = -1
TEACHER_ROLES = ("owner", "teacher")


@dataclass(frozen=True)
class Plan:
    code: str
    name: str
    tier: str  # free | premium | song_pack | education
    months: int  # 0 = không giới hạn thời gian (gói Free)
    price: int  # đồng
    description: str
    # Gói bán trực tiếp trên web hay phải liên hệ (Education ký hợp đồng với trung tâm).
    purchasable: bool
    # Các ý ngắn để web hiện thành danh sách có dấu tick.
    features: tuple[str, ...] = ()
    # Giới hạn của gói, hiện riêng trên bảng giá (khách 2026-11-19: "cần mấy con số giới hạn thể hiện ở trên web").
    limits: tuple[str, ...] = ()
    uploads: int = 0  # lượt tải bài của một kỳ
    chat: int = 0  # lượt hỏi trợ lý của một kỳ


def premium_quota(settings: Settings, plan_code: str) -> tuple[int, int]:
    """(lượt tải bài, lượt hỏi trợ lý) cho cả một kỳ Premium."""
    table = {
        "premium_1m": (settings.premium_1m_uploads, settings.premium_1m_chat),
        "premium_6m": (settings.premium_6m_uploads, settings.premium_6m_chat),
        "premium_12m": (settings.premium_12m_uploads, settings.premium_12m_chat),
    }
    return table.get(plan_code, (settings.premium_1m_uploads, settings.premium_1m_chat))


def _n(value: int) -> str:
    """1300 -> "1.300" (cách viết số của Việt Nam)."""
    return f"{value:,}".replace(",", ".")


def plan_catalog(settings: Settings) -> list[Plan]:
    premium_features = (
        "Phân tích bài hát bằng AI",
        "Luyện tập theo từng đoạn của bài",
        "Gợi ý luyện tập theo tiến độ",
        "Theo dõi kết quả và tiến độ",
        "Email nhắc luyện tập",
        "Chấm nốt và nhịp",
    )
    trial = settings.chat_trial_quota

    def premium(code: str, months: int, price: int, label: str) -> Plan:
        uploads, chat = premium_quota(settings, code)
        scope = "cho kỳ 1 tháng" if months == 1 else f"tổng cho cả {months} tháng"
        limits = [f"{_n(uploads)} lượt tải bài {scope}", f"{_n(chat)} lượt hỏi trợ lý AI {scope}"]
        if months > 1:
            limits.append("Không cấp lại hằng tháng")
        limits.append("Lượt chưa dùng hết hạn cùng kỳ")
        return Plan(
            code=code,
            name=label,
            tier="premium",
            months=months,
            price=price,
            description=f"{_n(uploads)} lượt tải bài và {_n(chat)} lượt hỏi trợ lý AI {scope}.",
            purchasable=True,
            features=premium_features,
            limits=tuple(limits),
            uploads=uploads,
            chat=chat,
        )

    return [
        Plan(
            code="free",
            name="Free",
            tier="free",
            months=0,
            price=0,
            description=(
                "Dành cho người mới bắt đầu: làm quen nốt nhạc, học hợp âm cơ bản, luyện tập có hướng dẫn với các bài "
                f"có sẵn trong thư viện, {trial} lượt hỏi trợ lý AI dùng thử."
            ),
            purchasable=False,
            features=(
                "Làm quen với các nốt nhạc",
                "Học 6 hợp âm cơ bản",
                "Luyện tập có hướng dẫn với bài có sẵn trong thư viện",
                "Dùng thử trợ lý AI",
            ),
            limits=(
                "Luyện tập với bài có sẵn trong thư viện",
                f"{trial} lượt hỏi trợ lý AI dùng thử cho mỗi tài khoản",
                "Không cấp lại hằng tháng",
            ),
            chat=trial,
        ),
        premium("premium_1m", 1, settings.price_premium_1m, "Premium 1 tháng"),
        premium("premium_6m", 6, settings.price_premium_6m, "Premium 6 tháng"),
        premium("premium_12m", 12, settings.price_premium_12m, "Premium 12 tháng"),
        Plan(
            code="song_pack_1m",
            name="Pay-per-song",
            tier="song_pack",
            months=1,
            price=settings.price_song_pack,
            description=(
                f"Tự chọn và tải lên {settings.song_pack_uploads} bài hát, dùng công cụ luyện tập của Premium cho "
                "các bài đó trong 1 tháng."
            ),
            purchasable=True,
            features=(
                f"Tự chọn và tải lên {settings.song_pack_uploads} bài hát",
                "Phân tích bài hát bằng AI",
                "Luyện tập theo từng đoạn",
                "Hướng dẫn, theo dõi tiến độ và chấm điểm",
            ),
            limits=(
                f"{settings.song_pack_uploads} lượt tải bài, dùng trong 1 tháng",
                f"Không có lượt hỏi trả phí, dùng tiếp {trial} lượt dùng thử",
                "Hết hạn thì 2 bài khóa luyện tập, vẫn còn trong thư viện",
            ),
            uploads=settings.song_pack_uploads,
        ),
        Plan(
            code="education_monthly",
            name="Education",
            tier="education",
            # Giá theo tháng (khách chốt 2026-10-24). Không bán trên web nên `months` chỉ để hiển thị.
            months=1,
            price=settings.price_education_monthly,
            description=(
                "Dành cho trung tâm âm nhạc: giáo viên tạo lớp và tải bài để giao, học sinh luyện bài được giao, "
                "giáo viên xem kết quả và theo dõi tiến độ, nối việc dạy trên lớp với luyện tập tại nhà."
            ),
            purchasable=False,
            limits=(
                "5 tài khoản giáo viên mỗi trung tâm",
                "Mỗi giáo viên tối đa 20 học sinh (tối đa 100 học sinh mỗi trung tâm)",
                "50 lượt tải bài mỗi tháng, dùng chung cho các giáo viên, không cộng dồn sang tháng sau",
                "Chỉ giáo viên tải bài; giao lại hoặc luyện lại bài đã xử lý không tốn thêm lượt",
                "Không có trợ lý AI",
            ),
            uploads=50,
        ),
    ]


def get_plan(settings: Settings, code: str) -> Optional[Plan]:
    for plan in plan_catalog(settings):
        if plan.code == code:
            return plan
    return None


def plan_to_dict(plan: Plan) -> dict:
    return {
        "code": plan.code,
        "name": plan.name,
        "tier": plan.tier,
        "months": plan.months,
        "price": plan.price,
        "description": plan.description,
        "purchasable": plan.purchasable,
        "features": list(plan.features),
        "limits": list(plan.limits),
        "uploads": plan.uploads,
        "chat": plan.chat,
    }


def add_months(start: datetime, months: int) -> datetime:
    """Cộng tháng theo lịch, giữ nguyên ngày trong tháng; ngày 31 sang tháng ngắn thì lùi về ngày cuối.

    Không dùng `timedelta(days=30)` vì gói "1 tháng" mua ngày 31/1 phải hết hạn 28/2, không phải 2/3.
    """
    total = start.month - 1 + months
    year = start.year + total // 12
    month = total % 12 + 1
    day = min(start.day, calendar.monthrange(year, month)[1])
    return start.replace(year=year, month=month, day=day)


def month_start(now: datetime) -> datetime:
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


# --- Tư cách thành viên trung tâm ------------------------------------------

ROLE_RANK = {"owner": 3, "teacher": 2, "student": 1}


def _best_membership(
    members: list[OrgMember], orgs: dict[str, Org], now: datetime
) -> Optional[tuple[OrgMember, Org]]:
    """Tư cách thành viên tốt nhất trong các tổ chức CÒN HẠN (owner > teacher > student)."""
    best: Optional[tuple[OrgMember, Org]] = None
    for member in members:
        org = orgs.get(member.org_id)
        if org is None or not (org.term_start <= now <= org.term_end):
            continue
        if best is None or ROLE_RANK.get(member.role, 0) > ROLE_RANK.get(best[0].role, 0):
            best = (member, org)
    return best


def active_org_membership(
    session: Session, user_id: int, now: Optional[datetime] = None
) -> Optional[tuple[OrgMember, Org]]:
    now = now or utcnow()
    members = list(session.exec(select(OrgMember).where(OrgMember.user_id == user_id)).all())
    if not members:
        return None
    org_ids = {m.org_id for m in members}
    orgs = {o.id: o for o in session.exec(select(Org).where(Org.id.in_(org_ids))).all()}  # type: ignore[attr-defined]
    return _best_membership(members, orgs, now)


# --- Quyền hiện tại -----------------------------------------------------------


@dataclass(frozen=True)
class Entitlement:
    tier: str  # free | premium | education (premium thắng education khi có cả hai)
    source: str  # free | subscription | org | admin
    expires_at: Optional[datetime] = None
    plan_code: Optional[str] = None
    org: Optional[Org] = None
    org_role: Optional[str] = None  # owner | teacher | student
    premium: Optional[PlanPeriod] = None  # kỳ Premium đang chạy
    packs: tuple[PlanPeriod, ...] = field(default_factory=tuple)  # các kỳ Pay-per-song còn hạn, hết hạn sớm trước
    is_admin: bool = False

    @property
    def can_teach(self) -> bool:
        return self.is_admin or (self.org is not None and self.org_role in TEACHER_ROLES)

    @property
    def full_access(self) -> bool:
        """Có quyền luyện mọi bài của mình (bài Pay-per-song hết hạn mở lại khi có Premium hoặc Education)."""
        return self.is_admin or self.premium is not None or self.org is not None


def _entitlement(
    user: Optional[User],
    membership: Optional[tuple[OrgMember, Org]],
    periods: list[PlanPeriod],
    now: datetime,
) -> Entitlement:
    """Dựng quyền từ dữ liệu ĐÃ nạp sẵn (không truy vấn)."""
    if user is None:
        return Entitlement(tier="free", source="free")
    if user.is_admin:
        return Entitlement(tier="premium", source="admin", is_admin=True)
    live = [p for p in periods if p.starts_at <= now < p.ends_at]
    premium = next((p for p in sorted(live, key=lambda p: p.starts_at) if p.kind == "premium"), None)
    packs = tuple(sorted((p for p in live if p.kind == "song_pack"), key=lambda p: (p.ends_at, p.id or 0)))
    org, role = (membership[1], membership[0].role) if membership else (None, None)
    if premium is not None:
        # Ngày hết hạn hiển thị là cuối chuỗi kỳ nối đuôi (đã mua gia hạn thì người dùng thấy ngày xa nhất).
        chain_end = max(p.ends_at for p in periods if p.kind == "premium")
        return Entitlement(
            tier="premium", source="subscription", expires_at=chain_end, plan_code=premium.plan_code,
            org=org, org_role=role, premium=premium, packs=packs,
        )
    if org is not None:
        return Entitlement(
            tier="education", source="org", expires_at=org.term_end, plan_code=org.plan_code,
            org=org, org_role=role, packs=packs,
        )
    return Entitlement(tier="free", source="free", packs=packs)


def _user_periods(session: Session, user_ids: list[int], now: datetime) -> dict[int, list[PlanPeriod]]:
    """Kỳ chưa hết hạn của các người dùng (một truy vấn)."""
    out: dict[int, list[PlanPeriod]] = {}
    if not user_ids:
        return out
    rows = session.exec(
        select(PlanPeriod).where(PlanPeriod.user_id.in_(user_ids), PlanPeriod.ends_at > now)  # type: ignore[attr-defined]
    ).all()
    for p in rows:
        out.setdefault(p.user_id, []).append(p)
    return out


def resolve_entitlement(
    session: Session, user: Optional[User], settings: Settings, now: Optional[datetime] = None
) -> Entitlement:
    """Quyền hiện tại của một người dùng. Khách chưa đăng nhập cũng trả về gói Free."""
    now = now or utcnow()
    if user is None or user.is_admin:
        return _entitlement(user, None, [], now)
    membership = active_org_membership(session, user.id, now)
    return _entitlement(user, membership, _user_periods(session, [user.id], now).get(user.id, []), now)


def resolve_entitlements(
    session: Session, users: list[User], settings: Settings, now: Optional[datetime] = None
) -> dict[int, Entitlement]:
    """Quyền của NHIỀU người dùng bằng tối đa 3 truy vấn, không phụ thuộc số người (trang quản trị)."""
    now = now or utcnow()
    ids = [u.id for u in users if u.id is not None and not u.is_admin]
    members: dict[int, list[OrgMember]] = {}
    orgs: dict[str, Org] = {}
    periods = _user_periods(session, ids, now)
    if ids:
        rows = list(session.exec(select(OrgMember).where(OrgMember.user_id.in_(ids))).all())  # type: ignore[attr-defined]
        for member in rows:
            members.setdefault(member.user_id, []).append(member)
        org_ids = {m.org_id for m in rows}
        if org_ids:
            orgs = {o.id: o for o in session.exec(select(Org).where(Org.id.in_(org_ids))).all()}  # type: ignore[attr-defined]
    out: dict[int, Entitlement] = {}
    for user in users:
        if user.id is None:
            continue
        membership = _best_membership(members.get(user.id, []), orgs, now)
        out[user.id] = _entitlement(user, membership, periods.get(user.id, []), now)
    return out


# --- Lượt tải bài (phân tích bằng AI) -----------------------------------------------


def _jobs_used(session: Session, *where) -> int:
    stmt = select(func.count()).select_from(Job).where(Job.status != "failed", *where)
    return int(session.exec(stmt).one())


def period_uploads_used(session: Session, period_id: int) -> int:
    return _jobs_used(session, Job.period_id == period_id)


def org_uploads_used(session: Session, org_id: str, now: Optional[datetime] = None) -> int:
    now = now or utcnow()
    return _jobs_used(session, Job.org_id == org_id, Job.created_at >= month_start(now))


def free_uploads_used(session: Session, user_id: int, now: Optional[datetime] = None) -> int:
    """Lượt Free trong tháng (mặc định Free có 0 lượt; giữ để admin nới bằng biến môi trường)."""
    now = now or utcnow()
    return _jobs_used(
        session,
        Job.owner_id == user_id,
        Job.period_id.is_(None),  # type: ignore[union-attr]
        Job.org_id.is_(None),  # type: ignore[union-attr]
        Job.created_at >= month_start(now),
    )


@dataclass(frozen=True)
class UploadSource:
    kind: str  # admin | org | premium | song_pack | free
    remaining: int  # UNLIMITED = không giới hạn
    quota: int
    used: int
    period_id: Optional[int] = None
    org_id: Optional[str] = None
    ends_at: Optional[datetime] = None


def upload_sources(session: Session, user: User, settings: Settings, ent: Entitlement) -> list[UploadSource]:
    """Các nguồn lượt tải bài theo THỨ TỰ trừ: trung tâm (giáo viên) -> kỳ Premium -> Pay-per-song (sắp hết hạn
    trước) -> Free. Giáo viên tải bài, kể cả để dùng riêng, trừ vào lượt của trung tâm trước (user duyệt 2026-11-19)."""
    if ent.is_admin:
        return [UploadSource(kind="admin", remaining=UNLIMITED, quota=UNLIMITED, used=0)]
    out: list[UploadSource] = []
    if ent.org is not None and ent.org_role in TEACHER_ROLES:
        quota = ent.org.upload_quota_monthly
        used = org_uploads_used(session, ent.org.id)
        out.append(
            UploadSource(
                kind="org", remaining=UNLIMITED if not quota else max(0, quota - used), quota=quota or UNLIMITED,
                used=used, org_id=ent.org.id,
            )
        )
    for p in ([ent.premium] if ent.premium else []) + list(ent.packs):
        used = period_uploads_used(session, p.id)  # type: ignore[arg-type]
        out.append(
            UploadSource(
                kind=p.kind, remaining=max(0, p.upload_quota - used), quota=p.upload_quota, used=used,
                period_id=p.id, ends_at=p.ends_at,
            )
        )
    if settings.free_audio_jobs > 0:
        used = free_uploads_used(session, user.id)
        out.append(
            UploadSource(kind="free", remaining=max(0, settings.free_audio_jobs - used), quota=settings.free_audio_jobs, used=used)
        )
    return out


def _no_upload_message(ent: Entitlement, sources: list[UploadSource]) -> str:
    mid = " Nhập file MIDI/MusicXML vẫn không tốn lượt."
    if ent.org is not None and ent.org_role in TEACHER_ROLES and any(s.kind == "org" for s in sources):
        src = next(s for s in sources if s.kind == "org")
        return (
            f"Trung tâm đã dùng hết {src.quota} lượt tải bài của tháng này. Lượt được cấp lại vào đầu tháng sau." + mid
        )
    if ent.org is not None and not sources:
        return "Gói Education chỉ cho giáo viên tải bài. Học sinh luyện các bài giáo viên giao." + mid
    if sources:
        return (
            "Bạn đã dùng hết lượt tải bài (phân tích file âm thanh hoặc ảnh sheet) của gói hiện tại. Lượt không "
            "cấp lại giữa kỳ; mua thêm gói "
            "Premium hoặc Pay-per-song để phân tích thêm." + mid
        )
    return (
        "Gói Free luyện tập với các bài có sẵn trong thư viện. Mua gói Premium hoặc Pay-per-song để phân tích bài "
        "của bạn bằng AI." + mid
    )


def charge_upload(
    session: Session, user: User, settings: Settings, ent: Optional[Entitlement] = None
) -> tuple[Optional[int], Optional[str]]:
    """Chọn nguồn lượt cho một job phân tích mới, trả (period_id, org_id) để gắn vào Job; hết lượt thì 402.

    Gọi lần cuối dưới `quota_lock(f"user:{id}")` ngay trước khi ghi job. Lượt của trung tâm dùng chung giữa nhiều
    giáo viên nên khóa thêm theo trung tâm.
    """
    ent = ent or resolve_entitlement(session, user, settings)
    if ent.org is not None and ent.org_role in TEACHER_ROLES:
        quota_lock(session, f"org-upload:{ent.org.id}")
    sources = upload_sources(session, user, settings, ent)
    for src in sources:
        if src.remaining == UNLIMITED or src.remaining > 0:
            return src.period_id, src.org_id
    raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, _no_upload_message(ent, sources))


def enforce_audio_quota(session: Session, user: User, settings: Settings, ent: Optional[Entitlement] = None) -> None:
    """Kiểm sớm (trước khi nhận file) để không tải lên rồi mới báo hết lượt."""
    charge_upload(session, user, settings, ent)


# --- Lượt hỏi trợ lý ----------------------------------------------------------------


@dataclass(frozen=True)
class ChatAllowance:
    kind: str  # admin | premium | trial | education | guest
    quota: int
    used: int
    period_id: Optional[int] = None

    @property
    def remaining(self) -> int:
        return max(0, self.quota - self.used)


ADMIN_CHAT_QUOTA = 10_000


def chat_allowance(session: Session, user: Optional[User], settings: Settings, ent: Entitlement) -> ChatAllowance:
    if user is None:
        return ChatAllowance(kind="guest", quota=0, used=0)
    if ent.is_admin:
        return ChatAllowance(kind="admin", quota=ADMIN_CHAT_QUOTA, used=0)
    base = select(func.count()).select_from(ChatMessage).where(ChatMessage.role == "user", ChatMessage.user_id == user.id)
    if ent.premium is not None:
        used = int(session.exec(base.where(ChatMessage.period_id == ent.premium.id)).one())
        return ChatAllowance(kind="premium", quota=ent.premium.chat_quota, used=used, period_id=ent.premium.id)
    if ent.org is not None:
        return ChatAllowance(kind="education", quota=0, used=0)
    used = int(
        session.exec(
            base.where(ChatMessage.period_id.is_(None), ChatMessage.created_at >= settings.chat_trial_since)  # type: ignore[union-attr]
        ).one()
    )
    return ChatAllowance(kind="trial", quota=settings.chat_trial_quota, used=used)


# --- Bài Pay-per-song hết hạn ------------------------------------------------------


def expired_pack_ids(session: Session, period_ids: set[int], now: Optional[datetime] = None) -> set[int]:
    if not period_ids:
        return set()
    now = now or utcnow()
    rows = session.exec(
        select(PlanPeriod.id).where(PlanPeriod.id.in_(period_ids), PlanPeriod.ends_at <= now)  # type: ignore[attr-defined,union-attr]
    ).all()
    return {int(r) for r in rows}


def song_locked(session: Session, song: SongRecord, settings: Settings, now: Optional[datetime] = None) -> bool:
    """Bài phân tích bằng lượt Pay-per-song đã hết kỳ và chủ bài không có Premium / Education: khóa luyện tập.

    Bài đã công khai (admin duyệt) thuộc thư viện chung nên không khóa. Bài không bị xóa (bài vẫn thuộc người dùng).
    """
    if song.pack_period_id is None or song.is_public:
        return False
    if not expired_pack_ids(session, {song.pack_period_id}, now):
        return False
    owner = session.get(User, song.owner_id)
    return not resolve_entitlement(session, owner, settings, now).full_access


LOCKED_MESSAGE = (
    "Gói Pay-per-song của bài này đã hết hạn nên bài đang khóa luyện tập (bài vẫn nằm trong thư viện của bạn). "
    "Mua lại Pay-per-song hoặc gói Premium để mở lại."
)


# --- Kích hoạt gói -----------------------------------------------------------------


def activate_plan(
    session: Session,
    user_id: int,
    plan: Plan,
    *,
    source: str = "payos",
    payment_id: Optional[str] = None,
    now: Optional[datetime] = None,
) -> PlanPeriod:
    """Thêm một kỳ cho gói vừa mua (hoặc admin cấp). Không commit: người gọi commit chung.

    Premium: kỳ mới bắt đầu khi kỳ Premium cuối cùng hết (mua sớm không mất ngày nào, nhưng lượt của từng kỳ hết hạn
    cùng kỳ đó). Pay-per-song: bắt đầu ngay, 1 tháng.
    """
    now = now or utcnow()
    if plan.tier == "song_pack":
        period = PlanPeriod(
            user_id=user_id, kind="song_pack", plan_code=plan.code, source=source, payment_id=payment_id,
            starts_at=now, ends_at=add_months(now, plan.months or 1), upload_quota=plan.uploads, chat_quota=0,
        )
        session.add(period)
        session.flush()
        return period

    # FOR UPDATE trên dòng Subscription: hai đơn của cùng người kích hoạt cùng lúc phải nối đuôi nhau, không cùng đọc
    # một ngày hết hạn cũ. SQLite (dev/test) bỏ qua mệnh đề này, ghi vốn đã tuần tự.
    sub = session.exec(select(Subscription).where(Subscription.user_id == user_id).with_for_update()).first()
    last_end = session.exec(
        select(func.max(PlanPeriod.ends_at)).where(PlanPeriod.user_id == user_id, PlanPeriod.kind == "premium")
    ).one()
    start = last_end if last_end is not None and last_end > now else now
    ends = add_months(start, plan.months or 1)
    period = PlanPeriod(
        user_id=user_id, kind="premium", plan_code=plan.code, source=source, payment_id=payment_id,
        starts_at=start, ends_at=ends, upload_quota=plan.uploads, chat_quota=plan.chat,
    )
    session.add(period)
    if sub is None:
        sub = Subscription(
            user_id=user_id, plan="premium", plan_code=plan.code, source=source, started_at=start, expires_at=ends
        )
    else:
        if sub.expires_at <= now:
            sub.started_at = start
        sub.plan = "premium"
        sub.plan_code = plan.code
        sub.source = source
        sub.expires_at = ends
        sub.updated_at = now
    session.add(sub)
    session.flush()
    return period


# --- Hiển thị -------------------------------------------------------------------------


def period_to_dict(p: PlanPeriod, used: int, chat_used: Optional[int] = None) -> dict:
    return {
        "id": p.id,
        "kind": p.kind,
        "planCode": p.plan_code,
        "startsAt": iso_utc(p.starts_at),
        "endsAt": iso_utc(p.ends_at),
        "uploadQuota": p.upload_quota,
        "uploadsUsed": used,
        "chatQuota": p.chat_quota,
        "chatUsed": chat_used,
    }


def entitlement_to_dict(ent: Entitlement) -> dict:
    return {
        "tier": ent.tier,
        "source": ent.source,
        "planCode": ent.plan_code,
        "expiresAt": iso_utc(ent.expires_at),
        "canTeach": ent.can_teach,
        "org": ({"id": ent.org.id, "name": ent.org.name, "role": ent.org_role} if ent.org is not None else None),
        # Máy chủ cũ trả `limits.canTeach`; giữ để bản web chưa cập nhật (trong lúc chờ Vercel build) vẫn chạy.
        "limits": {"canTeach": ent.can_teach},
    }


def usage_snapshot(session: Session, user: User, settings: Settings, ent: Entitlement) -> dict:
    sources = upload_sources(session, user, settings, ent)
    chat = chat_allowance(session, user, settings, ent)
    uploads_left = (
        UNLIMITED if any(s.remaining == UNLIMITED for s in sources) else sum(s.remaining for s in sources)
    )
    return {
        "uploadsRemaining": uploads_left,
        "uploadSources": [
            {
                "kind": s.kind, "quota": s.quota, "used": s.used, "remaining": s.remaining,
                "endsAt": iso_utc(s.ends_at),
            }
            for s in sources
        ],
        "chat": {"kind": chat.kind, "quota": chat.quota, "used": chat.used, "remaining": chat.remaining},
        "songCount": song_count(session, user.id),
    }


def song_count(session: Session, user_id: int) -> int:
    return int(session.exec(select(func.count()).select_from(SongRecord).where(SongRecord.owner_id == user_id)).one())


# --- Chặn khi vượt hạn mức ------------------------------------------------
# Trả 402 (Payment Required) để web phân biệt "hết hạn mức, mời nâng cấp" với lỗi khác.

# Khóa hạn mức: kiểm "đã dùng bao nhiêu" rồi mới ghi là hai bước, nên nhiều request song song của cùng người đều đếm
# thấy còn lượt và cùng lọt (ví dụ 20 lần phân tích cùng lúc, tốn GPU Kaggle thật). Gọi `quota_lock` ngay trước lần
# kiểm CUỐI rồi ghi và commit: request thứ hai chờ tới khi request thứ nhất commit, và lúc đó đếm được bản ghi mới.
# Advisory lock của Postgres tự nhả khi giao dịch kết thúc. Số namespace riêng cho PianoAI vì CSDL Supabase dùng chung
# với dự án khác. SQLite (dev/test) không có advisory lock: bỏ qua.
QUOTA_LOCK_NAMESPACE = 0x50_49  # "PI"


def quota_lock(session: Session, key: str) -> None:
    if session.get_bind().dialect.name != "postgresql":
        return
    session.connection().execute(
        text("SELECT pg_advisory_xact_lock(:ns, hashtext(:k))"), {"ns": QUOTA_LOCK_NAMESPACE, "k": key}
    )


def enforce_song_quota(session: Session, user: User, settings: Settings, ent: Optional[Entitlement] = None) -> None:
    """Trần chống lạm dụng số bài trong thư viện riêng (không phải hạn mức của gói)."""
    if user.is_admin or settings.max_songs_per_user <= 0:
        return
    used = song_count(session, user.id)
    if used >= settings.max_songs_per_user:
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED,
            f"Thư viện của bạn đã có {used} bài, đạt giới hạn {settings.max_songs_per_user} bài. Xóa bớt bài cũ.",
        )

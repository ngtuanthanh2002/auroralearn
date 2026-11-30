"""Trang quản trị: số liệu tổng quan, danh sách người dùng và đối soát thanh toán.

Trước đây quyền admin nằm rải rác (xem mọi job trong trang tải lên, mở trường ở /admin/orgs, cấp gói
thì phải gọi API bằng tay). Gom lại một chỗ để người vận hành không phải nhớ từng đường dẫn.

Các endpoint số liệu CHỈ ĐỌC. Phần kiểm duyệt (duyệt bài công khai, xử lý báo vi phạm bản quyền) có ghi.
"""

from __future__ import annotations

import csv
import io
from datetime import timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlmodel import Session, select

from app.auth import require_admin
from app.db import get_session
from app.models import (
    Assignment,
    ClassRoom,
    CopyrightReport,
    Feedback,
    Job,
    Org,
    Payment,
    PracticeSession,
    SongRecord,
    Subscription,
    User,
    iso_utc,
    utcnow,
)
from app.services import billing
from app.services.email_templates import copyright_report_result, copyright_takedown, publish_decision
from app.services.game import GAME_SONG_ID
from app.services.songs import WITHOUT_DATA, delete_song_record, moderate

router = APIRouter(prefix="/admin", tags=["admin"])

RECENT_DAYS = 7
REVENUE_DAYS = 30


def _count_sub(model, *where):
    """Một phép đếm dạng truy vấn con, để gộp nhiều phép đếm vào MỘT lượt đi về CSDL."""
    stmt = select(func.count()).select_from(model)
    if where:
        stmt = stmt.where(*where)
    return stmt.scalar_subquery()


def _count_by(session: Session, column, ids: list[int]) -> dict[int, int]:
    """Đếm theo nhóm cho một danh sách khóa: `{khóa: số dòng}`, một truy vấn cho cả trang."""
    if not ids:
        return {}
    rows = session.exec(select(column, func.count()).where(column.in_(ids)).group_by(column)).all()
    return {int(key): int(count) for key, count in rows}


def _sum_sub(column, *where):
    stmt = select(func.coalesce(func.sum(column), 0))
    if where:
        stmt = stmt.where(*where)
    return stmt.scalar_subquery()


@router.get("/overview")
def overview(
    request: Request,
    session: Session = Depends(get_session),
    _: User = Depends(require_admin),
) -> dict:
    """Số liệu tổng quan cho trang quản trị.

    Toàn bộ là đếm, và gộp vào MỘT truy vấn duy nhất (mỗi con số là một truy vấn con trong cùng câu SELECT).
    Trước đây là hơn 20 câu lệnh chạy lần lượt, mỗi câu một lượt đi về Supabase: đo trên production 2026-09-20
    mất 1,6-1,9 giây chỉ để đếm.
    """
    state = request.app.state
    settings = state.settings
    now = utcnow()
    recent = now - timedelta(days=RECENT_DAYS)
    job_statuses = ("queued", "uploading", "running", "downloading", "succeeded", "failed")

    cols = {
        "users": _count_sub(User),
        "admins": _count_sub(User, User.is_admin == True),  # noqa: E712
        "emailVerified": _count_sub(User, User.email_verified == True),  # noqa: E712
        "usersRecent": _count_sub(User, User.created_at >= recent),
        "songs": _count_sub(SongRecord, SongRecord.id != GAME_SONG_ID),  # bài của mini game không phải bài trong thư viện
        "songsPublic": _count_sub(SongRecord, SongRecord.is_public == True),  # noqa: E712
        "songsPending": _count_sub(SongRecord, SongRecord.publish_state == "pending"),
        "openReports": _count_sub(CopyrightReport, CopyrightReport.status == "open"),
        "sessions": _count_sub(PracticeSession),
        "sessionsRecent": _count_sub(PracticeSession, PracticeSession.started_at >= recent),
        "orgs": _count_sub(Org),
        "orgsActive": _count_sub(Org, Org.term_start <= now, Org.term_end >= now),
        "classes": _count_sub(ClassRoom, ClassRoom.archived == False),  # noqa: E712
        "assignments": _count_sub(Assignment, Assignment.archived == False),  # noqa: E712
        "activeSubscriptions": _count_sub(Subscription, Subscription.expires_at > now),
        "paidPayments": _count_sub(Payment, Payment.status == "paid"),
        "pendingPayments": _count_sub(Payment, Payment.status == "pending"),
        "revenueTotal": _sum_sub(Payment.amount, Payment.status == "paid"),
        "revenueRecent": _sum_sub(
            Payment.amount, Payment.status == "paid", Payment.paid_at >= now - timedelta(days=REVENUE_DAYS)
        ),
        **{f"job_{st}": _count_sub(Job, Job.status == st) for st in job_statuses},
    }
    row = session.exec(select(*[sub.label(name) for name, sub in cols.items()])).one()
    n = {name: int(value or 0) for name, value in zip(cols.keys(), row)}

    return {
        "users": {
            "total": n["users"],
            "admins": n["admins"],
            "emailVerified": n["emailVerified"],
            "newRecent": n["usersRecent"],
        },
        "songs": {
            "total": n["songs"],
            "public": n["songsPublic"],
            "pendingReview": n["songsPending"],
            "openReports": n["openReports"],
        },
        "practice": {"sessions": n["sessions"], "sessionsRecent": n["sessionsRecent"]},
        "jobs": {st: n[f"job_{st}"] for st in job_statuses},
        "school": {
            "orgs": n["orgs"],
            "orgsActive": n["orgsActive"],
            "classes": n["classes"],
            "assignments": n["assignments"],
        },
        "billing": {
            "activeSubscriptions": n["activeSubscriptions"],
            "paidPayments": n["paidPayments"],
            "revenueTotal": n["revenueTotal"],
            "revenueRecent": n["revenueRecent"],
            "pendingPayments": n["pendingPayments"],
        },
        "system": {
            "dispatcher": state.dispatcher.name,
            "payosEnabled": settings.payos_enabled,
            "emailEnabled": settings.email_enabled,
            "storageBackend": settings.storage_backend,
            "environment": settings.environment,
            # Giới hạn của từng gói đúng như bảng giá hiện cho người dùng.
            "planLimits": [
                {"name": p.name, "limits": list(p.limits)} for p in billing.plan_catalog(settings)
            ],
        },
        "recentDays": RECENT_DAYS,
        "revenueDays": REVENUE_DAYS,
    }


@router.get("/users")
def list_users(
    request: Request,
    q: Optional[str] = Query(None, description="Lọc theo email, khớp một phần"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_session),
    _: User = Depends(require_admin),
) -> dict:
    """Danh sách người dùng kèm gói hiện tại.

    Sắp theo id giảm dần (id tăng dần theo thời gian tạo) để dùng luôn khóa chính, khỏi phải thêm
    chỉ mục cho `created_at`. Tìm theo email dùng LIKE hai đầu nên không chỉ mục nào đỡ được; chấp
    nhận vì bảng người dùng nhỏ, khi nào lớn thì chuyển sang tìm kiếm toàn văn.
    """
    settings = request.app.state.settings
    stmt = select(User)
    total_stmt = select(func.count()).select_from(User)
    if q:
        pattern = f"%{q.strip().lower()}%"
        stmt = stmt.where(User.email.like(pattern))  # type: ignore[attr-defined]
        total_stmt = total_stmt.where(User.email.like(pattern))  # type: ignore[attr-defined]
    total = int(session.exec(total_stmt).one())
    rows = list(session.exec(stmt.order_by(User.id.desc()).offset(offset).limit(limit)).all())  # type: ignore[attr-defined]

    # Mọi số liệu của cả trang lấy bằng 5 truy vấn, không phụ thuộc số dòng. Trước đây mỗi dòng tốn 4 lượt đi về
    # CSDL (quyền + đếm bài + đếm buổi tập): đo trên production 2026-09-20, 19 người dùng mất 4,4 giây.
    ids = [u.id for u in rows if u.id is not None]
    ents = billing.resolve_entitlements(session, rows, settings)
    songs = _count_by(session, SongRecord.owner_id, ids)
    sessions = _count_by(session, PracticeSession.user_id, ids)

    items = [
        {
            "id": user.id,
            "email": user.email,
            "isAdmin": user.is_admin,
            "emailVerified": user.email_verified,
            "createdAt": iso_utc(user.created_at),
            "tier": ents[user.id].tier,
            "source": ents[user.id].source,
            "expiresAt": iso_utc(ents[user.id].expires_at),
            "orgName": ents[user.id].org.name if ents[user.id].org is not None else None,
            "songCount": songs.get(user.id, 0),
            "sessionCount": sessions.get(user.id, 0),
        }
        for user in rows
        if user.id is not None
    ]
    return {"total": total, "items": items}


@router.get("/payments")
def list_payments(
    status: Optional[str] = Query(None, description="pending, paid, cancelled, expired, failed"),
    limit: int = Query(25, ge=1, le=200),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_session),
    _: User = Depends(require_admin),
) -> dict:
    """Đơn thanh toán của MỌI người dùng, để đối soát với sao kê ngân hàng. Có phân trang như danh sách người dùng."""
    stmt = select(Payment)
    total_stmt = select(func.count()).select_from(Payment)
    if status:
        stmt = stmt.where(Payment.status == status)
        total_stmt = total_stmt.where(Payment.status == status)
    total = int(session.exec(total_stmt).one())
    rows = list(session.exec(stmt.order_by(Payment.created_at.desc()).offset(offset).limit(limit)).all())  # type: ignore[attr-defined]
    emails = {
        uid: email
        for uid, email in session.exec(select(User.id, User.email).where(User.id.in_([p.user_id for p in rows]))).all()  # type: ignore[union-attr]
    } if rows else {}
    items = [
        {
            "orderCode": p.order_code,
            "email": emails.get(p.user_id),
            "planCode": p.plan_code,
            "amount": p.amount,
            "status": p.status,
            "reference": p.reference,
            "createdAt": iso_utc(p.created_at),
            "paidAt": iso_utc(p.paid_at),
        }
        for p in rows
    ]
    return {"total": total, "items": items}


# ---------------------------------------------------------------------------
# Kiểm duyệt: bài chờ công khai và báo vi phạm bản quyền
# ---------------------------------------------------------------------------

MODERATION_LIMIT = 100


def _song_row(record: SongRecord, owner: Optional[User]) -> dict:
    return {
        "id": record.id,
        "title": record.title,
        "artist": record.artist,
        "source": record.source,
        "ownerEmail": owner.email if owner else None,
        "isPublic": record.is_public,
        "publishState": record.publish_state,
        "moderationNote": record.moderation_note,
        "requestedAt": iso_utc(record.publish_requested_at),
        "rightsConfirmedAt": iso_utc(record.rights_confirmed_at),
        "createdAt": iso_utc(record.created_at),
    }


def _report_row(r: CopyrightReport, song: Optional[SongRecord], owner: Optional[User]) -> dict:
    return {
        "id": r.id,
        "status": r.status,
        "songId": r.song_id,
        "songTitle": r.song_title,
        "song": _song_row(song, owner) if song else None,
        "name": r.name,
        "email": r.email,
        "reason": r.reason,
        "evidenceUrl": r.evidence_url,
        "resolutionNote": r.resolution_note,
        "createdAt": iso_utc(r.created_at),
        "resolvedAt": iso_utc(r.resolved_at),
    }


@router.get("/moderation")
def moderation_queue(session: Session = Depends(get_session), _: User = Depends(require_admin)) -> dict:
    """Bài chờ duyệt công khai (cũ trước), báo cáo vi phạm đang mở (cũ trước) và 20 báo cáo xử lý gần nhất."""
    pending = session.exec(
        select(SongRecord)
        .options(WITHOUT_DATA)
        .where(SongRecord.publish_state == "pending")
        .order_by(SongRecord.publish_requested_at)  # type: ignore[arg-type]
        .limit(MODERATION_LIMIT)
    ).all()
    open_reports = session.exec(
        select(CopyrightReport)
        .where(CopyrightReport.status == "open")
        .order_by(CopyrightReport.created_at)  # type: ignore[arg-type]
        .limit(MODERATION_LIMIT)
    ).all()
    done_reports = session.exec(
        select(CopyrightReport)
        .where(CopyrightReport.status != "open")
        .order_by(CopyrightReport.created_at.desc())  # type: ignore[attr-defined]
        .limit(20)
    ).all()
    song_ids = {r.song_id for r in [*open_reports, *done_reports] if r.song_id}
    songs = (
        {s.id: s for s in session.exec(select(SongRecord).options(WITHOUT_DATA).where(SongRecord.id.in_(song_ids))).all()}  # type: ignore[attr-defined]
        if song_ids
        else {}
    )
    owner_ids = {s.owner_id for s in [*pending, *songs.values()]}
    owners = (
        {u.id: u for u in session.exec(select(User).where(User.id.in_(owner_ids))).all()}  # type: ignore[union-attr]
        if owner_ids
        else {}
    )

    def row(r: CopyrightReport) -> dict:
        song = songs.get(r.song_id) if r.song_id else None
        return _report_row(r, song, owners.get(song.owner_id) if song else None)

    return {
        "pendingSongs": [_song_row(s, owners.get(s.owner_id)) for s in pending],
        "openReports": [row(r) for r in open_reports],
        "recentReports": [row(r) for r in done_reports],
    }


class ModerateBody(BaseModel):
    approve: bool
    note: Optional[str] = Field(default=None, max_length=1000)


@router.post("/songs/{song_id}/moderate")
def moderate_song(
    song_id: str,
    body: ModerateBody,
    request: Request,
    session: Session = Depends(get_session),
    admin: User = Depends(require_admin),
) -> dict:
    record = session.get(SongRecord, song_id)
    if record is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy bài hát")
    moderate(record, admin, body.approve, body.note)
    session.add(record)
    session.commit()
    session.refresh(record)
    owner = session.get(User, record.owner_id)
    if owner is not None and owner.id != admin.id:
        url = f"{request.app.state.settings.web_base_url}/learn/{record.id}"
        request.app.state.email.enqueue(
            publish_decision(owner.email, record.title, body.approve, record.moderation_note, url)
        )
    return _song_row(record, owner)


class ResolveBody(BaseModel):
    # remove: gỡ khỏi thư viện chung (chủ bài vẫn dùng riêng) | delete: xóa hẳn bài | reject: giữ nguyên bài
    action: str = Field(pattern="^(remove|delete|reject)$")
    note: Optional[str] = Field(default=None, max_length=1000)


@router.post("/reports/{report_id}/resolve")
def resolve_report(
    report_id: int,
    body: ResolveBody,
    request: Request,
    session: Session = Depends(get_session),
    admin: User = Depends(require_admin),
) -> dict:
    """Xử lý một báo cáo. Gỡ hoặc xóa bài thì mọi báo cáo đang mở của cùng bài được đóng theo."""
    report = session.get(CopyrightReport, report_id)
    if report is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy báo cáo")
    if report.status != "open":
        raise HTTPException(status.HTTP_409_CONFLICT, "Báo cáo này đã được xử lý")
    note = (body.note or "").strip() or None
    now = utcnow()
    record = session.get(SongRecord, report.song_id) if report.song_id else None
    if body.action in ("remove", "delete") and record is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Bài đã không còn, chỉ có thể đóng báo cáo")
    outcome = {"remove": "removed", "delete": "deleted", "reject": "rejected"}[body.action]
    targets = [report]
    if body.action != "reject" and record is not None:
        targets = list(
            session.exec(
                select(CopyrightReport).where(CopyrightReport.song_id == record.id, CopyrightReport.status == "open")
            ).all()
        )
    for r in targets:
        r.status = outcome
        r.resolution_note = note
        r.resolved_by = admin.id
        r.resolved_at = now
        session.add(r)
    owner = session.get(User, record.owner_id) if record is not None else None
    title = record.title if record is not None else report.song_title
    if body.action == "remove" and record is not None:
        record.is_public = False
        record.publish_state = "removed"
        record.publish_requested_at = None
        record.moderation_note = note or "Gỡ khỏi thư viện chung do báo cáo vi phạm bản quyền."
        session.add(record)
    session.commit()
    reporter_emails = [r.email for r in targets]
    closed = len(targets)
    if body.action == "delete" and record is not None:
        delete_song_record(session, request.app.state.storage, record)
    email = request.app.state.email
    if owner is not None and body.action != "reject" and owner.id != admin.id:
        email.enqueue(copyright_takedown(owner.email, title, body.action == "delete", note))
    for addr in dict.fromkeys(reporter_emails):
        email.enqueue(copyright_report_result(addr, title, outcome))
    return {"id": report_id, "status": outcome, "closed": closed}


# ---------------------------------------------------------------------------
# Đánh giá trải nghiệm của người dùng (minh chứng độ hoàn thiện sản phẩm)
# ---------------------------------------------------------------------------

VN_TZ = timezone(timedelta(hours=7))


def _csv_text(value: Optional[str]) -> str:
    """Chữ người dùng tự gõ: ô bắt đầu bằng = + - @ bị Excel hiểu thành công thức -> thêm dấu nháy đơn phía trước."""
    v = value or ""
    return "'" + v if v[:1] in ("=", "+", "-", "@", "\t", "\r") else v


def _feedback_filters(rating: Optional[int], quotable: bool) -> list:
    where = []
    if rating is not None:
        where.append(Feedback.rating == rating)
    if quotable:
        where.append(Feedback.allow_quote == True)  # noqa: E712
    return where


def _feedback_rows(session: Session, rows: list[Feedback]) -> list[dict]:
    ids = {f.user_id for f in rows if f.user_id is not None}
    emails = {uid: email for uid, email in session.exec(select(User.id, User.email).where(User.id.in_(ids))).all()} if ids else {}  # type: ignore[union-attr]
    return [
        {
            "id": f.id,
            "rating": f.rating,
            "tags": list(f.tags or []),
            "comment": f.comment,
            "allowQuote": f.allow_quote,
            "email": emails.get(f.user_id) if f.user_id is not None else None,
            "songId": f.song_id,
            "songTitle": f.song_title,
            "mode": f.mode,
            "instrument": f.instrument,
            "inputSource": f.input_source,
            "score": f.score,
            "createdAt": iso_utc(f.created_at),
        }
        for f in rows
    ]


def _feedback_tag_counts(session: Session) -> dict[str, int]:
    """Số lần mỗi thẻ được chọn. Postgres: tách mảng JSONB và GROUP BY ngay trong CSDL, chỉ trả về vài dòng.
    SQLite (máy dev, test) không có hàm đó nên đếm bằng Python."""
    if session.get_bind().dialect.name == "postgresql":
        tag = select(func.jsonb_array_elements_text(Feedback.tags).label("tag")).subquery()
        return {str(t): int(c) for t, c in session.exec(select(tag.c.tag, func.count()).group_by(tag.c.tag)).all()}
    counts: dict[str, int] = {}
    for tags in session.exec(select(Feedback.tags)).all():
        for t in tags or []:
            counts[t] = counts.get(t, 0) + 1
    return counts


@router.get("/feedback")
def list_feedback(
    rating: Optional[int] = Query(None, ge=1, le=5),
    quotable: bool = Query(False, description="Chỉ đánh giá người dùng cho phép trích dẫn"),
    limit: int = Query(25, ge=1, le=200),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_session),
    _: User = Depends(require_admin),
) -> dict:
    """Tổng hợp (trên TOÀN BỘ đánh giá, không theo bộ lọc) + danh sách theo bộ lọc, mới nhất trước.

    Cả trang dùng 4 câu SQL cố định: một câu cho mọi con số (phân bố sao, 7 ngày, cho phép trích dẫn, tổng theo bộ
    lọc), một câu đếm thẻ, một câu lấy trang, một câu lấy email. Trước 2026-10-25 là 7 câu và đếm thẻ bằng cách kéo cột
    `tags` của TOÀN BỘ bảng về Python (chậm dần theo số đánh giá).
    """
    where = _feedback_filters(rating, quotable)
    since = utcnow() - timedelta(days=RECENT_DAYS)
    cols = {
        **{f"r{k}": _count_sub(Feedback, Feedback.rating == k) for k in range(1, 6)},
        "recent": _count_sub(Feedback, Feedback.created_at >= since),
        "quotable": _count_sub(Feedback, Feedback.allow_quote == True),  # noqa: E712
        "total": _count_sub(Feedback, *where),
    }
    row = session.exec(select(*[sub.label(name) for name, sub in cols.items()])).one()
    n = {name: int(value or 0) for name, value in zip(cols.keys(), row)}
    dist = {k: n[f"r{k}"] for k in range(1, 6)}
    count = sum(dist.values())
    average = round(sum(r * c for r, c in dist.items()) / count, 2) if count else None
    tag_counts = _feedback_tag_counts(session)
    recent = n["recent"]
    quotable_count = n["quotable"]
    total = n["total"]
    rows = list(
        session.exec(
            select(Feedback).where(*where).order_by(Feedback.created_at.desc()).offset(offset).limit(limit)  # type: ignore[attr-defined]
        ).all()
    )
    return {
        "summary": {
            "count": count,
            "average": average,
            "distribution": {str(k): v for k, v in dist.items()},
            "tags": tag_counts,
            "recent7d": recent,
            "quotable": quotable_count,
        },
        "total": total,
        "items": _feedback_rows(session, rows),
    }


@router.get("/feedback.csv")
def export_feedback_csv(
    rating: Optional[int] = Query(None, ge=1, le=5),
    quotable: bool = Query(False),
    session: Session = Depends(get_session),
    _: User = Depends(require_admin),
) -> Response:
    """Xuất CSV (UTF-8 có BOM để Excel đọc đúng tiếng Việt). Không có email người gửi: file này dùng làm minh chứng,
    có thể chuyển cho người ngoài."""
    where = _feedback_filters(rating, quotable)
    rows = list(session.exec(select(Feedback).where(*where).order_by(Feedback.created_at.desc())).all())  # type: ignore[attr-defined]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Thời gian (giờ Việt Nam)", "Số sao", "Thẻ", "Nhận xét", "Cho phép trích dẫn", "Bài", "Chế độ",
                "Nhạc cụ", "Chơi bằng", "Điểm buổi chơi", "Đã đăng nhập"])
    for f in rows:
        local = f.created_at.replace(tzinfo=timezone.utc).astimezone(VN_TZ).strftime("%Y-%m-%d %H:%M")
        w.writerow([
            local,
            f.rating,
            ", ".join(f.tags or []),
            _csv_text(f.comment),
            "có" if f.allow_quote else "không",
            _csv_text(f.song_title),
            f.mode or "",
            f.instrument or "",
            f.input_source or "",
            "" if f.score is None else round(f.score, 1),
            "có" if f.user_id is not None else "không",
        ])
    return Response(
        content="﻿" + buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="aurora-danh-gia.csv"'},
    )

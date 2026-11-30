"""Tổ chức (trường) dùng gói Education.

Chỉ admin hệ thống tạo được tổ chức và đặt kì hiệu lực, vì gói này bán theo hợp đồng chứ không
bán trên web. Sau đó người quản trị của trường (`owner`) tự thêm giáo viên và học sinh.
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, delete, select

from app.auth import get_current_user, require_admin
from app.db import get_session
from app.models import ClassMember, ClassRoom, Org, OrgMember, User, iso_utc, to_utc_naive, utcnow
from app.schemas import OrgIn, OrgMemberIn, OrgUpdateIn
from app.services.classes import (
    ensure_teacher_seat,
    find_user_by_email,
    get_org,
    lock_org_seats,
    org_member_count,
    org_member_counts,
    org_role,
    org_teacher_counts,
    org_to_dict,
    require_org_manager,
    teacher_seat_ids,
    teacher_student_counts,
)
from app.services.email_templates import org_invite

router = APIRouter(prefix="/orgs", tags=["orgs"])

# Nhãn vai trò dùng trong thư mời (giữ cùng chữ với giao diện web, xem web/src/lib/api/classes.ts).
ROLE_LABEL = {"owner": "Quản trị trung tâm", "teacher": "Giáo viên", "student": "Học sinh"}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_org(
    body: OrgIn,
    session: Session = Depends(get_session),
    admin: User = Depends(require_admin),
) -> dict:
    org = Org(
        name=body.name.strip(),
        contact_email=(body.contactEmail or "").strip().lower() or None,
        seat_limit=body.seatLimit,
        teacher_limit=body.teacherLimit,
        students_per_teacher=body.studentsPerTeacher,
        upload_quota_monthly=body.uploadQuotaMonthly,
        term_start=to_utc_naive(body.termStart),
        term_end=to_utc_naive(body.termEnd),
        note=body.note,
        created_by=admin.id,
    )
    session.add(org)
    session.commit()
    session.refresh(org)
    return org_to_dict(org, member_count=0, my_role=None, teacher_count=0)


@router.get("")
def list_orgs(
    limit: int = Query(100, ge=1, le=500),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> list[dict]:
    """Admin thấy mọi tổ chức; người khác chỉ thấy tổ chức mình là thành viên."""
    if user.is_admin:
        orgs = session.exec(
            select(Org).order_by(Org.created_at.desc()).limit(limit)  # type: ignore[attr-defined]
        ).all()
        roles: dict[str, Optional[str]] = {}
    else:
        members = session.exec(select(OrgMember).where(OrgMember.user_id == user.id)).all()
        roles = {m.org_id: m.role for m in members}
        orgs = (
            session.exec(
                select(Org).where(Org.id.in_(list(roles))).order_by(Org.created_at.desc())  # type: ignore[attr-defined]
            ).all()
            if roles
            else []
        )
    # Đếm thành viên cho cả danh sách bằng một câu: trước 2026-10-25 là một câu cho mỗi trường (N+1, đo bằng
    # tests/test_admin_queries.py: 18 trường = 20 câu với admin, 12 trường = 26 câu với thành viên).
    counts = org_member_counts(session, [o.id for o in orgs])
    teachers = org_teacher_counts(session, [o.id for o in orgs])
    return [
        org_to_dict(
            o, member_count=counts.get(o.id, 0), my_role=roles.get(o.id), teacher_count=teachers.get(o.id, 0)
        )
        for o in orgs
    ]


@router.get("/{org_id}")
def get_org_detail(
    org_id: str,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    org = get_org(session, org_id)
    role = org_role(session, org_id, user)
    if not user.is_admin and role is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy tổ chức")
    return org_to_dict(
        org,
        member_count=org_member_count(session, org_id),
        my_role=role,
        teacher_count=len(teacher_seat_ids(session, org_id)),
    )


@router.put("/{org_id}")
def update_org(
    org_id: str,
    body: OrgUpdateIn,
    session: Session = Depends(get_session),
    _: User = Depends(require_admin),
) -> dict:
    """Chỉ admin hệ thống sửa được kì hiệu lực và số chỗ (đó là điều khoản hợp đồng)."""
    org = get_org(session, org_id)
    if body.name is not None:
        org.name = body.name.strip()
    if body.contactEmail is not None:
        org.contact_email = body.contactEmail.strip().lower() or None
    if body.seatLimit is not None:
        org.seat_limit = body.seatLimit
    # Hạ hạn mức dưới số đang dùng: giữ người cũ, chỉ chặn người mới (xem services/classes.py).
    if body.teacherLimit is not None:
        org.teacher_limit = body.teacherLimit
    if body.studentsPerTeacher is not None:
        org.students_per_teacher = body.studentsPerTeacher
    if body.uploadQuotaMonthly is not None:
        org.upload_quota_monthly = body.uploadQuotaMonthly
    if body.termStart is not None:
        org.term_start = to_utc_naive(body.termStart)
    if body.termEnd is not None:
        org.term_end = to_utc_naive(body.termEnd)
    if body.note is not None:
        org.note = body.note
    if org.term_end <= org.term_start:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Ngày kết thúc kì phải sau ngày bắt đầu")
    org.updated_at = utcnow()
    session.add(org)
    session.commit()
    session.refresh(org)
    return org_to_dict(
        org, member_count=org_member_count(session, org_id), teacher_count=len(teacher_seat_ids(session, org_id))
    )


@router.get("/{org_id}/members")
def list_members(
    org_id: str,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> list[dict]:
    org = get_org(session, org_id)
    role = org_role(session, org_id, user)
    if not user.is_admin and role not in ("owner", "teacher"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ quản trị viên và giáo viên của trung tâm được xem")
    rows = session.exec(
        select(OrgMember).where(OrgMember.org_id == org.id).order_by(OrgMember.created_at)  # type: ignore[attr-defined]
    ).all()
    users = {
        u.id: u
        for u in session.exec(select(User).where(User.id.in_([m.user_id for m in rows]))).all()  # type: ignore[union-attr]
    } if rows else {}
    students = teacher_student_counts(session, org.id)
    return [
        {
            "userId": m.user_id,
            "email": users[m.user_id].email if m.user_id in users else None,
            "role": m.role,
            # Số học sinh đang dạy (mọi lớp chưa lưu trữ), để trường thấy ai sắp đủ hạn mức.
            "studentCount": students.get(m.user_id, 0) if m.role in ("teacher", "owner") else None,
            "createdAt": iso_utc(m.created_at),
        }
        for m in rows
    ]


@router.post("/{org_id}/members", status_code=status.HTTP_201_CREATED)
def add_member(
    org_id: str,
    body: OrgMemberIn,
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    org = require_org_manager(session, org_id, user)
    target = find_user_by_email(session, body.email)
    lock_org_seats(session, org.id)
    if body.role == "teacher":
        ensure_teacher_seat(session, org, target.id)
    existing = session.exec(
        select(OrgMember).where(OrgMember.org_id == org.id, OrgMember.user_id == target.id)
    ).first()
    if existing is not None:
        if existing.role in ("teacher", "owner") and body.role == "student":
            _refuse_if_teaching(session, org.id, target.id)
        existing.role = body.role
        session.add(existing)
        session.commit()
        return {"userId": target.id, "email": target.email, "role": existing.role}
    if org.seat_limit and org_member_count(session, org.id) >= org.seat_limit:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Trung tâm đã dùng hết {org.seat_limit} chỗ theo hợp đồng. Liên hệ để mở rộng.",
        )
    member = OrgMember(org_id=org.id, user_id=target.id, role=body.role)
    session.add(member)
    try:
        session.commit()
    except IntegrityError as e:  # hai request thêm cùng lúc
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Người này đã ở trong trung tâm") from e
    settings = request.app.state.settings
    request.app.state.email.enqueue(
        org_invite(
            target.email,
            org.name,
            ROLE_LABEL.get(member.role, member.role),
            f"{settings.web_base_url.rstrip('/')}/classes",
        )
    )
    return {"userId": target.id, "email": target.email, "role": member.role}


def _refuse_if_teaching(session: Session, org_id: str, user_id: int) -> None:
    """Giáo viên còn lớp đang hoạt động thì không gỡ khỏi trường / không hạ xuống học sinh được."""
    teaching = session.exec(
        select(ClassRoom).where(
            ClassRoom.org_id == org_id, ClassRoom.teacher_id == user_id, ClassRoom.archived == False  # noqa: E712
        )
    ).first()
    if teaching is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Giáo viên này còn lớp đang hoạt động. Lưu trữ hoặc đổi giáo viên phụ trách trước.",
        )


@router.delete("/{org_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(
    org_id: str,
    user_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> Response:
    org = require_org_manager(session, org_id, user)
    member = session.exec(
        select(OrgMember).where(OrgMember.org_id == org.id, OrgMember.user_id == user_id)
    ).first()
    if member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Người này không ở trong trung tâm")
    _refuse_if_teaching(session, org.id, user_id)
    # Rời trường thì rời luôn các lớp của trường: trước 2026-09-21 học sinh đã bị gỡ vẫn đọc được bài riêng tư đang giao
    # và vẫn hiện trong bảng theo dõi của giáo viên. Kết quả đã đạt (AssignmentResult) được giữ lại để đối soát.
    class_ids = [c for c in session.exec(select(ClassRoom.id).where(ClassRoom.org_id == org.id)).all()]
    if class_ids:
        session.exec(  # type: ignore[call-overload]
            delete(ClassMember).where(ClassMember.class_id.in_(class_ids), ClassMember.user_id == user_id)  # type: ignore[attr-defined]
        )
    session.delete(member)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)

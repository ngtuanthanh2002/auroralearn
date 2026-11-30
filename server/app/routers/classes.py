"""Lớp học, bài giao và bảng theo dõi của giáo viên (gói Education).

Thứ tự khai báo route có ý nghĩa: các đường dẫn cố định (`/join`, `/assignments/mine`) phải đứng
trước `/{class_id}` để FastAPI không hiểu nhầm chúng là mã lớp.
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.auth import get_current_user
from app.db import get_session
from app.models import (
    Assignment,
    AssignmentResult,
    ClassMember,
    ClassRoom,
    Org,
    OrgMember,
    SongRecord,
    User,
    to_utc_naive,
    utcnow,
)
from app.schemas import AssignmentIn, AssignmentUpdateIn, ClassIn, ClassUpdateIn, JoinClassIn, TeacherCommentIn
from app.services.classes import (
    assignment_to_dict,
    class_to_dict,
    count_assignments,
    count_by_class,
    count_students,
    ensure_teacher_seat,
    generate_join_code,
    get_class,
    get_org,
    is_class_student,
    lock_org_seats,
    my_student_counts,
    org_member_count,
    org_role,
    require_class_access,
    require_class_teacher,
    result_to_dict,
    students_full_message,
    teacher_student_ids,
    teaches_class,
)
from app.services import rate_limit
from app.services.email_templates import assignment_new
from app.services.songs import WITHOUT_DATA, get_readable

router = APIRouter(prefix="/classes", tags=["classes"])


def _require_active_org_teacher(session: Session, org_id: str, user: User) -> Org:
    org = get_org(session, org_id)
    role = org_role(session, org_id, user)
    if not user.is_admin and role not in ("owner", "teacher"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ giáo viên của trung tâm được tạo lớp")
    if not user.is_admin and not (org.term_start <= utcnow() <= org.term_end):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Hợp đồng của trung tâm đã hết hiệu lực")
    return org


@router.post("", status_code=status.HTTP_201_CREATED)
def create_class(
    body: ClassIn,
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    settings = request.app.state.settings
    org = _require_active_org_teacher(session, body.orgId, user)
    if settings.max_classes_per_teacher:
        mine = int(
            session.exec(
                select(func.count())
                .select_from(ClassRoom)
                .where(ClassRoom.teacher_id == user.id, ClassRoom.archived == False)  # noqa: E712
            ).one()
        )
        if mine >= settings.max_classes_per_teacher:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"Bạn đang có {mine} lớp, đã đạt giới hạn {settings.max_classes_per_teacher} lớp.",
            )
    # Quản trị trường mở lớp đầu tiên thì bắt đầu chiếm một suất giáo viên của gói.
    if not user.is_admin and org_role(session, org.id, user) == "owner":
        lock_org_seats(session, org.id)
        ensure_teacher_seat(session, org, user.id)
    room = ClassRoom(
        org_id=org.id,
        teacher_id=user.id,
        name=body.name.strip(),
        description=body.description,
        join_code=generate_join_code(session),
    )
    session.add(room)
    session.commit()
    session.refresh(room)
    return class_to_dict(
        room,
        teacher=user,
        student_count=0,
        assignment_count=0,
        org=org,
        include_join_code=True,
        teacher_student_count=len(teacher_student_ids(session, org.id, user.id)),
    )


@router.get("")
def list_classes(
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    """Trả hai danh sách: lớp tôi dạy và lớp tôi học. Giáo viên kiêm học viên vẫn thấy đủ.

    Số truy vấn không tăng theo số lớp (trước 2026-09-21: mỗi lớp thêm 2 lượt đếm + 1 lượt đọc lớp).
    """
    roles = dict(session.exec(select(OrgMember.org_id, OrgMember.role).where(OrgMember.user_id == user.id)).all())
    teaching = [
        r
        for r in session.exec(
            select(ClassRoom)
            .where(ClassRoom.teacher_id == user.id)
            .order_by(ClassRoom.created_at.desc())  # type: ignore[attr-defined]
        ).all()
        # Giáo viên đã bị trường gỡ / đổi vai trò thì không còn thấy lớp cũ (xem teaches_class).
        if user.is_admin or roles.get(r.org_id) in ("teacher", "owner")
    ]
    studying = list(
        session.exec(
            select(ClassRoom)
            .join(ClassMember, ClassMember.class_id == ClassRoom.id)  # type: ignore[arg-type]
            .where(ClassMember.user_id == user.id)
            .order_by(ClassRoom.created_at.desc())  # type: ignore[attr-defined]
        ).all()
    )
    students, assignments = count_by_class(session, [r.id for r in teaching] + [r.id for r in studying])
    org_ids = {r.org_id for r in teaching} | {r.org_id for r in studying}
    orgs: dict[str, Org] = (
        {o.id: o for o in session.exec(select(Org).where(Org.id.in_(org_ids))).all()}  # type: ignore[attr-defined]
        if org_ids
        else {}
    )

    def org_of(room: ClassRoom) -> Optional[Org]:
        return orgs.get(room.org_id)

    mine_by_org = my_student_counts(session, user.id) if teaching else {}
    teachers = {
        u.id: u
        for u in session.exec(
            select(User).where(User.id.in_([r.teacher_id for r in studying]))  # type: ignore[union-attr]
        ).all()
    } if studying else {}
    return {
        "teaching": [
            class_to_dict(
                r,
                teacher=user,
                student_count=students.get(r.id, 0),
                assignment_count=assignments.get(r.id, 0),
                org=org_of(r),
                include_join_code=True,
                teacher_student_count=mine_by_org.get(r.org_id, 0),
            )
            for r in teaching
        ],
        "studying": [
            class_to_dict(
                r,
                teacher=teachers.get(r.teacher_id),
                student_count=students.get(r.id, 0),
                assignment_count=assignments.get(r.id, 0),
                org=org_of(r),
            )
            for r in studying
        ],
    }


@router.get("/assignments/mine")
def my_assignments(
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> list[dict]:
    """Mọi bài đang được giao cho các lớp tôi học, kèm kết quả của chính tôi."""
    class_ids = [m.class_id for m in session.exec(select(ClassMember).where(ClassMember.user_id == user.id)).all()]
    if not class_ids:
        return []
    rows = session.exec(
        select(Assignment).where(
            Assignment.class_id.in_(class_ids),  # type: ignore[attr-defined]
            Assignment.archived == False,  # noqa: E712
        )
    ).all()
    results = {
        r.assignment_id: r
        for r in session.exec(
            select(AssignmentResult).where(
                AssignmentResult.user_id == user.id,
                AssignmentResult.assignment_id.in_([a.id for a in rows]),  # type: ignore[attr-defined]
            )
        ).all()
    } if rows else {}
    songs = {
        s.id: s
        for s in session.exec(
            select(SongRecord).options(WITHOUT_DATA).where(SongRecord.id.in_([a.song_id for a in rows]))  # type: ignore[attr-defined]
        ).all()
    } if rows else {}
    classes = {c.id: c for c in (session.get(ClassRoom, cid) for cid in class_ids) if c is not None}
    out = []
    for a in sorted(rows, key=lambda x: (x.due_at is None, x.due_at or x.created_at)):
        item = assignment_to_dict(a, song=songs.get(a.song_id), result=results.get(a.id))
        room = classes.get(a.class_id)
        item["className"] = room.name if room else None
        out.append(item)
    return out


@router.post("/join")
def join_class(
    body: JoinClassIn,
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    settings = request.app.state.settings
    key = f"user:{user.id}"
    retry = rate_limit.key_failures_blocked(
        session,
        "class_join",
        key,
        max_count=settings.class_join_max_failures,
        window_minutes=settings.class_join_window_minutes,
    )
    if retry is not None:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Bạn nhập sai mã lớp quá nhiều lần, thử lại sau ít phút.",
            headers={"Retry-After": str(retry)},
        )
    room = session.exec(select(ClassRoom).where(ClassRoom.join_code == body.joinCode)).first()
    if room is None or room.archived:
        rate_limit.record(session, "class_join", key, rate_limit.client_ip(request), success=False)
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mã lớp không đúng hoặc lớp đã đóng")
    if room.teacher_id == user.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "Bạn là giáo viên của lớp này")
    if is_class_student(session, room.id, user.id):
        return class_to_dict(room, student_count=count_students(session, room.id), org=session.get(Org, room.org_id))
    org = session.get(Org, room.org_id)
    if org is not None and not (org.term_start <= utcnow() <= org.term_end):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Hợp đồng của trung tâm đã hết hiệu lực")
    if settings.max_students_per_class and count_students(session, room.id) >= settings.max_students_per_class:
        raise HTTPException(status.HTTP_409_CONFLICT, "Lớp đã đủ số học sinh tối đa")
    if org is not None:
        # Đếm rồi thêm dưới khóa của trường: hai học sinh nhập mã cùng lúc không vượt hạn mức.
        lock_org_seats(session, org.id)
        if org.students_per_teacher:
            current = teacher_student_ids(session, org.id, room.teacher_id)
            if user.id not in current and len(current) >= org.students_per_teacher:
                raise HTTPException(status.HTTP_409_CONFLICT, students_full_message(org))
        # Vào lớp là thành học sinh của trường để được hưởng gói Education (trước 2026-11-17 chỉ người được
        # quản trị trường thêm bằng email mới có quyền Education, học sinh vào bằng mã vẫn là gói Free).
        if org_role(session, org.id, user) is None:
            if org.seat_limit and org_member_count(session, org.id) >= org.seat_limit:
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    f"Trung tâm đã dùng hết {org.seat_limit} chỗ theo hợp đồng. Liên hệ trung tâm để mở rộng.",
                )
            session.add(OrgMember(org_id=org.id, user_id=user.id, role="student"))
    session.add(ClassMember(class_id=room.id, user_id=user.id))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()  # hai lần bấm liên tiếp
    return class_to_dict(room, student_count=count_students(session, room.id), org=org)


@router.get("/{class_id}")
def get_class_detail(
    class_id: str,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    room = require_class_access(session, class_id, user)
    is_teacher = teaches_class(session, room, user)
    return class_to_dict(
        room,
        teacher=session.get(User, room.teacher_id),
        student_count=count_students(session, class_id),
        assignment_count=count_assignments(session, class_id),
        org=session.get(Org, room.org_id),
        include_join_code=is_teacher,
        teacher_student_count=len(teacher_student_ids(session, room.org_id, room.teacher_id)) if is_teacher else None,
    )


@router.put("/{class_id}")
def update_class(
    class_id: str,
    body: ClassUpdateIn,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    room = require_class_teacher(session, class_id, user)
    if body.name is not None:
        room.name = body.name.strip()
    if body.description is not None:
        room.description = body.description
    if body.archived is False and room.archived:
        # Mở lại lớp đã lưu trữ: học sinh của lớp được tính lại vào hạn mức của giáo viên.
        org = session.get(Org, room.org_id)
        if org is not None:
            lock_org_seats(session, org.id)
            if org_role(session, org.id, session.get(User, room.teacher_id) or user) == "owner":
                ensure_teacher_seat(session, org, room.teacher_id)
            if org.students_per_teacher:
                after = teacher_student_ids(session, org.id, room.teacher_id, extra_class_id=room.id)
                before = teacher_student_ids(session, org.id, room.teacher_id)
                if len(after) > org.students_per_teacher and len(after) > len(before):
                    raise HTTPException(
                        status.HTTP_409_CONFLICT,
                        f"Mở lại lớp này thì giáo viên có {len(after)} học sinh, vượt hạn mức "
                        f"{org.students_per_teacher} của gói. Bớt học sinh ở lớp khác trước.",
                    )
    if body.archived is not None:
        room.archived = body.archived
    room.updated_at = utcnow()
    session.add(room)
    session.commit()
    session.refresh(room)
    return class_to_dict(
        room,
        teacher=session.get(User, room.teacher_id),
        student_count=count_students(session, class_id),
        assignment_count=count_assignments(session, class_id),
        org=session.get(Org, room.org_id),
        include_join_code=True,
        teacher_student_count=len(teacher_student_ids(session, room.org_id, room.teacher_id)),
    )


@router.get("/{class_id}/students")
def list_students(
    class_id: str,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> list[dict]:
    require_class_teacher(session, class_id, user)
    rows = session.exec(
        select(ClassMember).where(ClassMember.class_id == class_id).order_by(ClassMember.created_at)  # type: ignore[attr-defined]
    ).all()
    users = {
        u.id: u
        for u in session.exec(select(User).where(User.id.in_([m.user_id for m in rows]))).all()  # type: ignore[union-attr]
    } if rows else {}
    from app.models import iso_utc

    return [
        {
            "userId": m.user_id,
            "email": users[m.user_id].email if m.user_id in users else None,
            "joinedAt": iso_utc(m.created_at),
        }
        for m in rows
    ]


@router.delete("/{class_id}/students/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_student(
    class_id: str,
    user_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> Response:
    """Giáo viên xóa học sinh khỏi lớp, hoặc chính học sinh đó tự rời lớp."""
    room = get_class(session, class_id)
    is_teacher = teaches_class(session, room, user)
    if not is_teacher and user.id != user_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Không có quyền")
    member = session.exec(
        select(ClassMember).where(ClassMember.class_id == class_id, ClassMember.user_id == user_id)
    ).first()
    if member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Học sinh không ở trong lớp")
    session.delete(member)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Bài giao -----------------------------------------------------------


def _get_assignment(session: Session, class_id: str, assignment_id: str) -> Assignment:
    assignment = session.get(Assignment, assignment_id)
    if assignment is None or assignment.class_id != class_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy bài giao")
    return assignment


def _notify_students(request: Request, session: Session, room: ClassRoom, assignment: Assignment, song) -> None:
    """Báo cho từng học sinh trong lớp có bài mới. Thư đi ở luồng nền nên không làm chậm giáo viên."""
    settings = request.app.state.settings
    url = f"{settings.web_base_url.rstrip('/')}/classes"
    ids = [m.user_id for m in session.exec(select(ClassMember).where(ClassMember.class_id == room.id)).all()]
    if not ids:
        return
    for student in session.exec(select(User).where(User.id.in_(ids))).all():  # type: ignore[union-attr]
        request.app.state.email.enqueue(
            assignment_new(
                student.email,
                room.name,
                assignment.title,
                song.title if song is not None else assignment.song_id,
                assignment.due_at,
                url,
            )
        )


@router.post("/{class_id}/assignments", status_code=status.HTTP_201_CREATED)
def create_assignment(
    class_id: str,
    body: AssignmentIn,
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    room = require_class_teacher(session, class_id, user)
    # Giáo viên phải đọc được bài mới giao được. Bài riêng tư của giáo viên vẫn giao được: học sinh
    # trong lớp đọc được nhờ services/songs.assigned_to_user.
    song = get_readable(session, body.songId, user)
    assignment = Assignment(
        class_id=class_id,
        song_id=song.id,
        title=body.title.strip(),
        instructions=body.instructions,
        difficulty=body.difficulty,
        hand=body.hand,
        target_score=body.targetScore,
        min_tempo=body.minTempo,
        due_at=to_utc_naive(body.dueAt) if body.dueAt else None,
        created_by=user.id,
    )
    session.add(assignment)
    session.commit()
    session.refresh(assignment)
    _notify_students(request, session, room, assignment, song)
    return assignment_to_dict(assignment, song=song)


@router.get("/{class_id}/assignments")
def list_assignments(
    class_id: str,
    includeArchived: bool = Query(False),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> list[dict]:
    require_class_access(session, class_id, user)
    stmt = select(Assignment).where(Assignment.class_id == class_id)
    if not includeArchived:
        stmt = stmt.where(Assignment.archived == False)  # noqa: E712
    rows = session.exec(stmt.order_by(Assignment.due_at)).all()  # type: ignore[attr-defined]
    songs = {
        s.id: s
        for s in session.exec(
            select(SongRecord).options(WITHOUT_DATA).where(SongRecord.id.in_([a.song_id for a in rows]))  # type: ignore[attr-defined]
        ).all()
    } if rows else {}
    results = {
        r.assignment_id: r
        for r in session.exec(
            select(AssignmentResult).where(
                AssignmentResult.user_id == user.id,
                AssignmentResult.assignment_id.in_([a.id for a in rows]),  # type: ignore[attr-defined]
            )
        ).all()
    } if rows else {}
    return [assignment_to_dict(a, song=songs.get(a.song_id), result=results.get(a.id)) for a in rows]


@router.put("/{class_id}/assignments/{assignment_id}")
def update_assignment(
    class_id: str,
    assignment_id: str,
    body: AssignmentUpdateIn,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    require_class_teacher(session, class_id, user)
    assignment = _get_assignment(session, class_id, assignment_id)
    for field, attr in (
        ("title", "title"),
        ("instructions", "instructions"),
        ("difficulty", "difficulty"),
        ("hand", "hand"),
        ("targetScore", "target_score"),
        ("minTempo", "min_tempo"),
        ("archived", "archived"),
    ):
        value = getattr(body, field)
        if value is not None:
            setattr(assignment, attr, value.strip() if field == "title" else value)
    if body.dueAt is not None:
        assignment.due_at = to_utc_naive(body.dueAt)
    assignment.updated_at = utcnow()
    session.add(assignment)
    session.commit()
    session.refresh(assignment)
    return assignment_to_dict(assignment, song=session.get(SongRecord, assignment.song_id, options=[WITHOUT_DATA]))


@router.delete("/{class_id}/assignments/{assignment_id}", status_code=status.HTTP_204_NO_CONTENT)
def archive_assignment(
    class_id: str,
    assignment_id: str,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> Response:
    """Lưu trữ thay vì xóa hẳn: kết quả học sinh đã đạt phải giữ lại để đối chiếu."""
    require_class_teacher(session, class_id, user)
    assignment = _get_assignment(session, class_id, assignment_id)
    assignment.archived = True
    assignment.updated_at = utcnow()
    session.add(assignment)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{class_id}/assignments/{assignment_id}/results")
def list_results(
    class_id: str,
    assignment_id: str,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> list[dict]:
    """Bảng theo dõi: MỌI học sinh trong lớp, kể cả người chưa luyện lần nào."""
    require_class_teacher(session, class_id, user)
    _get_assignment(session, class_id, assignment_id)
    members = session.exec(
        select(ClassMember).where(ClassMember.class_id == class_id).order_by(ClassMember.created_at)  # type: ignore[attr-defined]
    ).all()
    ids = [m.user_id for m in members]
    users = {
        u.id: u for u in session.exec(select(User).where(User.id.in_(ids))).all()  # type: ignore[union-attr]
    } if ids else {}
    results = {
        r.user_id: r
        for r in session.exec(
            select(AssignmentResult).where(AssignmentResult.assignment_id == assignment_id)
        ).all()
    }
    out = []
    for m in members:
        result = results.get(m.user_id)
        if result is None:
            out.append(
                {
                    "assignmentId": assignment_id,
                    "userId": m.user_id,
                    "studentEmail": users[m.user_id].email if m.user_id in users else None,
                    "attempts": 0,
                    "bestOverall": 0.0,
                    "bestSessionId": None,
                    "passed": False,
                    "passedAt": None,
                    "firstAttemptAt": None,
                    "lastAttemptAt": None,
                    "teacherComment": None,
                    "teacherReviewedAt": None,
                }
            )
        else:
            out.append(result_to_dict(result, student=users.get(m.user_id)))
    return out


@router.put("/{class_id}/assignments/{assignment_id}/results/{user_id}")
def comment_result(
    class_id: str,
    assignment_id: str,
    user_id: int,
    body: TeacherCommentIn,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    require_class_teacher(session, class_id, user)
    _get_assignment(session, class_id, assignment_id)
    if not is_class_student(session, class_id, user_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Học sinh không ở trong lớp")
    result = session.exec(
        select(AssignmentResult).where(
            AssignmentResult.assignment_id == assignment_id, AssignmentResult.user_id == user_id
        )
    ).first()
    if result is None:
        result = AssignmentResult(assignment_id=assignment_id, user_id=user_id)
    result.teacher_comment = body.comment
    result.teacher_reviewed_at = utcnow()
    result.updated_at = result.teacher_reviewed_at
    session.add(result)
    session.commit()
    session.refresh(result)
    return result_to_dict(result, student=session.get(User, user_id))

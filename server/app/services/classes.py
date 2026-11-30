"""Lớp học, bài giao và việc ghi nhận kết quả (gói Education cho trường).

Luồng: admin hệ thống tạo tổ chức (trường) sau khi ký hợp đồng -> thêm giáo viên vào tổ chức ->
giáo viên tạo lớp, nhận mã lớp -> học sinh nhập mã để vào lớp -> giáo viên giao bài từ thư viện ->
học sinh luyện ở nhà, MỖI buổi tập lưu lên server tự động đối chiếu với bài được giao và cập nhật
kết quả -> giáo viên xem bảng theo dõi và ghi nhận xét.

Không có bước "nộp bài" thủ công: học sinh chỉ cần luyện, hệ thống tự ghi. Quyết định này để học
sinh nhỏ tuổi không phải thao tác thêm, và để giáo viên thấy cả số lần thử chứ không chỉ lần cuối.
"""

from __future__ import annotations

import secrets
from datetime import datetime
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlmodel import Session, select

from app.models import (
    Assignment,
    AssignmentResult,
    ClassMember,
    ClassRoom,
    Org,
    OrgMember,
    PracticeSession,
    SongRecord,
    User,
    iso_utc,
    utcnow,
)
from app.services.songs import WITHOUT_DATA

# Bảng chữ cái cho mã lớp: bỏ 0/O/1/I/L để đọc qua điện thoại không nhầm.
JOIN_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
JOIN_CODE_LENGTH = 6

# Buổi tập phải phủ ít nhất ngần này phần bài thì mới được xét đạt (luyện lặp một ô nhịp rồi
# đạt điểm cao không tính là hoàn thành bài). Giá trị khởi điểm, cần tinh chỉnh.
MIN_RANGE_RATIO = 0.9
# Dung sai khi so tốc độ (số thực từ client).
TEMPO_EPS = 1e-6


def generate_join_code(session: Session, *, attempts: int = 20) -> str:
    for _ in range(attempts):
        code = "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(JOIN_CODE_LENGTH))
        if session.exec(select(ClassRoom).where(ClassRoom.join_code == code)).first() is None:
            return code
    raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Không sinh được mã lớp, thử lại")


# --- Quyền ---------------------------------------------------------------


def org_role(session: Session, org_id: str, user: User) -> Optional[str]:
    member = session.exec(
        select(OrgMember).where(OrgMember.org_id == org_id, OrgMember.user_id == user.id)
    ).first()
    return member.role if member else None


def get_org(session: Session, org_id: str) -> Org:
    org = session.get(Org, org_id)
    if org is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy tổ chức")
    return org


def require_org_manager(session: Session, org_id: str, user: User) -> Org:
    """Admin hệ thống hoặc người quản trị của chính tổ chức đó."""
    org = get_org(session, org_id)
    if user.is_admin or org_role(session, org_id, user) == "owner":
        return org
    raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ quản trị viên của tổ chức được phép")


def get_class(session: Session, class_id: str) -> ClassRoom:
    room = session.get(ClassRoom, class_id)
    if room is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy lớp")
    return room


def teaches_class(session: Session, room: ClassRoom, user: User) -> bool:
    """Có quyền giáo viên với lớp: admin hệ thống, quản trị trường, hoặc giáo viên phụ trách CÒN là giáo viên của trường.

    Trước 2026-09-21 chỉ so `room.teacher_id`: giáo viên đã bị trường gỡ (hoặc đổi thành học sinh) vẫn xem được email và
    kết quả học sinh, vẫn giao bài (mỗi bài gửi email cho cả lớp) và mở lại được lớp đã lưu trữ.
    """
    if user.is_admin:
        return True
    role = org_role(session, room.org_id, user)
    return role == "owner" or (room.teacher_id == user.id and role == "teacher")


def require_class_teacher(session: Session, class_id: str, user: User) -> ClassRoom:
    room = get_class(session, class_id)
    if teaches_class(session, room, user):
        return room
    raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ giáo viên phụ trách lớp được phép")


def is_class_student(session: Session, class_id: str, user_id: int) -> bool:
    return (
        session.exec(
            select(ClassMember).where(ClassMember.class_id == class_id, ClassMember.user_id == user_id)
        ).first()
        is not None
    )


def require_class_access(session: Session, class_id: str, user: User) -> ClassRoom:
    room = get_class(session, class_id)
    if teaches_class(session, room, user) or is_class_student(session, class_id, user.id):
        return room
    raise HTTPException(status.HTTP_403_FORBIDDEN, "Bạn không thuộc lớp này")


# --- Chuyển sang JSON ----------------------------------------------------


def class_to_dict(
    room: ClassRoom,
    *,
    teacher: Optional[User] = None,
    student_count: Optional[int] = None,
    assignment_count: Optional[int] = None,
    org: Optional[Org] = None,
    include_join_code: bool = False,
    teacher_student_count: Optional[int] = None,
) -> dict:
    out: dict = {
        "id": room.id,
        "orgId": room.org_id,
        "orgName": org.name if org else None,
        "name": room.name,
        "description": room.description,
        "teacherId": room.teacher_id,
        "teacherEmail": teacher.email if teacher else None,
        "archived": room.archived,
        "studentCount": student_count,
        "assignmentCount": assignment_count,
        "createdAt": iso_utc(room.created_at),
    }
    # Mã lớp chỉ hiện cho giáo viên: ai có mã là vào được lớp.
    if include_join_code:
        out["joinCode"] = room.join_code
        # Hạn mức học sinh của giáo viên phụ trách (cộng mọi lớp chưa lưu trữ), chỉ giáo viên thấy.
        out["teacherStudentCount"] = teacher_student_count
        out["studentsPerTeacher"] = org.students_per_teacher if org else None
    return out


def assignment_to_dict(
    assignment: Assignment, *, song: Optional[SongRecord] = None, result: Optional[AssignmentResult] = None
) -> dict:
    out: dict = {
        "id": assignment.id,
        "classId": assignment.class_id,
        "songId": assignment.song_id,
        "songTitle": song.title if song else None,
        "title": assignment.title,
        "instructions": assignment.instructions,
        "difficulty": assignment.difficulty,
        "hand": assignment.hand,
        "targetScore": assignment.target_score,
        "minTempo": assignment.min_tempo,
        "dueAt": iso_utc(assignment.due_at),
        "archived": assignment.archived,
        "createdAt": iso_utc(assignment.created_at),
    }
    if result is not None:
        out["myResult"] = result_to_dict(result)
    return out


def result_to_dict(result: AssignmentResult, *, student: Optional[User] = None) -> dict:
    return {
        "assignmentId": result.assignment_id,
        "userId": result.user_id,
        "studentEmail": student.email if student else None,
        "attempts": result.attempts,
        "bestOverall": result.best_overall,
        "bestSessionId": result.best_session_id,
        "passed": result.passed_at is not None,
        "passedAt": iso_utc(result.passed_at),
        "firstAttemptAt": iso_utc(result.first_attempt_at),
        "lastAttemptAt": iso_utc(result.last_attempt_at),
        "teacherComment": result.teacher_comment,
        "teacherReviewedAt": iso_utc(result.teacher_reviewed_at),
    }


# --- Ghi nhận kết quả ----------------------------------------------------


def session_meets(assignment: Assignment, practice: PracticeSession, song: Optional[SongRecord]) -> bool:
    """Buổi tập có đủ điều kiện đạt của bài giao không.

    Cố ý chặt: đúng độ khó, đúng tay được giao, không chậm hơn tốc độ tối thiểu, đủ điểm, và phải
    chơi gần hết bài. Chế độ "Chờ nốt" KHÔNG được tính đạt vì chế độ đó dừng lại chờ người học nên
    không đo được nhịp (xem web/src/lib/scoring/waitMode.ts).
    """
    if practice.mode != "play":
        return False
    if practice.difficulty != assignment.difficulty or practice.hand != assignment.hand:
        return False
    if practice.tempo_factor + TEMPO_EPS < assignment.min_tempo:
        return False
    if practice.overall < assignment.target_score:
        return False
    duration = song.duration_sec if song else 0.0
    if duration > 0:
        covered = max(0.0, practice.range_end - practice.range_start)
        if covered < MIN_RANGE_RATIO * duration:
            return False
    return True


def record_practice(session: Session, practice: PracticeSession, user: User) -> list[str]:
    """Đối chiếu một buổi tập vừa lưu với các bài đang được giao. Trả về id các bài đã cập nhật.

    Không commit: người gọi commit chung với buổi tập.
    """
    class_ids = [
        m.class_id for m in session.exec(select(ClassMember).where(ClassMember.user_id == user.id)).all()
    ]
    if not class_ids:
        return []
    assignments = session.exec(
        select(Assignment).where(
            Assignment.song_id == practice.song_id,
            Assignment.class_id.in_(class_ids),  # type: ignore[attr-defined]
            Assignment.archived == False,  # noqa: E712
        )
    ).all()
    if not assignments:
        return []
    song = session.get(SongRecord, practice.song_id, options=[WITHOUT_DATA])  # chỉ cần duration_sec
    now = utcnow()
    updated: list[str] = []
    for assignment in assignments:
        result = session.exec(
            select(AssignmentResult).where(
                AssignmentResult.assignment_id == assignment.id, AssignmentResult.user_id == user.id
            )
        ).first()
        if result is None:
            result = AssignmentResult(
                assignment_id=assignment.id, user_id=user.id, first_attempt_at=practice.started_at
            )
        result.attempts += 1
        result.last_attempt_at = practice.started_at
        if result.first_attempt_at is None:
            result.first_attempt_at = practice.started_at
        if practice.overall > result.best_overall or result.best_session_id is None:
            result.best_overall = practice.overall
            result.best_session_id = practice.id
        if result.passed_at is None and session_meets(assignment, practice, song):
            result.passed_at = now
        result.updated_at = now
        session.add(result)
        updated.append(assignment.id)
    return updated


def class_student_ids(session: Session, class_id: str) -> list[int]:
    return [
        m.user_id
        for m in session.exec(
            select(ClassMember).where(ClassMember.class_id == class_id).order_by(ClassMember.created_at)
        ).all()
    ]


def count_students(session: Session, class_id: str) -> int:
    return int(
        session.exec(
            select(func.count()).select_from(ClassMember).where(ClassMember.class_id == class_id)
        ).one()
    )


def count_assignments(session: Session, class_id: str) -> int:
    return int(
        session.exec(
            select(func.count())
            .select_from(Assignment)
            .where(Assignment.class_id == class_id, Assignment.archived == False)  # noqa: E712
        ).one()
    )


def count_by_class(session: Session, class_ids: list[str]) -> tuple[dict[str, int], dict[str, int]]:
    """(số học sinh, số bài đang giao) cho nhiều lớp trong 2 truy vấn GROUP BY thay vì 2 truy vấn mỗi lớp.

    Cùng điều kiện với `count_students` / `count_assignments`.
    """
    if not class_ids:
        return {}, {}
    students = dict(
        session.exec(
            select(ClassMember.class_id, func.count())
            .where(ClassMember.class_id.in_(class_ids))  # type: ignore[attr-defined]
            .group_by(ClassMember.class_id)
        ).all()
    )
    assignments = dict(
        session.exec(
            select(Assignment.class_id, func.count())
            .where(Assignment.class_id.in_(class_ids), Assignment.archived == False)  # type: ignore[attr-defined]  # noqa: E712
            .group_by(Assignment.class_id)
        ).all()
    )
    return students, assignments


def org_member_count(session: Session, org_id: str) -> int:
    return int(
        session.exec(select(func.count()).select_from(OrgMember).where(OrgMember.org_id == org_id)).one()
    )


def org_member_counts(session: Session, org_ids: list[str]) -> dict[str, int]:
    """Số thành viên của NHIỀU trường bằng MỘT câu GROUP BY (danh sách trường từng đếm cho từng trường: 1 + N câu)."""
    if not org_ids:
        return {}
    rows = session.exec(
        select(OrgMember.org_id, func.count()).where(OrgMember.org_id.in_(org_ids)).group_by(OrgMember.org_id)  # type: ignore[attr-defined]
    ).all()
    return {str(org_id): int(n) for org_id, n in rows}


# --- Hạn mức gói B2B: số giáo viên, số học sinh mỗi giáo viên -------------
#
# Khách chốt 2026-11-17: một gói có tối đa `Org.teacher_limit` (5) giáo viên, mỗi giáo viên tối đa
# `Org.students_per_teacher` (20) học sinh. Quy ước:
# - Suất giáo viên = thành viên vai trò `teacher` + quản trị trường (`owner`) ĐANG có lớp chưa lưu trữ. Quản trị
#   trường chỉ quản lý (không dạy) thì không chiếm suất.
# - Học sinh của một giáo viên = số người KHÁC NHAU trong mọi lớp chưa lưu trữ của giáo viên đó trong trường
#   (một học sinh học 2 lớp của cùng giáo viên chỉ tính 1). Lưu trữ lớp thì trả lại chỗ; mở lại lớp phải còn chỗ.
# - Hạ hạn mức xuống dưới số đang dùng: giữ người cũ, chỉ chặn người mới.
# Mọi chỗ thêm người đều chạy dưới `lock_org_seats` để hai request cùng lúc không vượt hạn mức.


def lock_org_seats(session: Session, org_id: str) -> None:
    """Khóa giao dịch theo trường (Postgres advisory lock, SQLite bỏ qua) trước khi đếm rồi thêm người."""
    from app.services.billing import quota_lock  # tránh import vòng ở mức module

    quota_lock(session, f"org-seats:{org_id}")


def teacher_seat_ids(session: Session, org_id: str) -> set[int]:
    teachers = set(
        session.exec(select(OrgMember.user_id).where(OrgMember.org_id == org_id, OrgMember.role == "teacher")).all()
    )
    owners = set(
        session.exec(select(OrgMember.user_id).where(OrgMember.org_id == org_id, OrgMember.role == "owner")).all()
    )
    if owners:
        teaching = set(
            session.exec(
                select(ClassRoom.teacher_id)
                .where(
                    ClassRoom.org_id == org_id,
                    ClassRoom.archived == False,  # noqa: E712
                    ClassRoom.teacher_id.in_(owners),  # type: ignore[attr-defined]
                )
                .distinct()
            ).all()
        )
        teachers |= teaching
    return {int(x) for x in teachers}


def org_teacher_counts(session: Session, org_ids: list[str]) -> dict[str, int]:
    """`len(teacher_seat_ids)` cho NHIỀU trường bằng 2 câu (danh sách trường không được N+1, xem test_admin_queries)."""
    if not org_ids:
        return {}
    members = session.exec(
        select(OrgMember.org_id, OrgMember.user_id, OrgMember.role).where(
            OrgMember.org_id.in_(org_ids), OrgMember.role.in_(("teacher", "owner"))  # type: ignore[attr-defined]
        )
    ).all()
    teaching = set(
        session.exec(
            select(ClassRoom.org_id, ClassRoom.teacher_id)
            .where(ClassRoom.org_id.in_(org_ids), ClassRoom.archived == False)  # type: ignore[attr-defined]  # noqa: E712
            .distinct()
        ).all()
    )
    seats: dict[str, set[int]] = {}
    for org_id, user_id, role in members:
        if role == "teacher" or (org_id, user_id) in teaching:
            seats.setdefault(str(org_id), set()).add(int(user_id))
    return {o: len(v) for o, v in seats.items()}


def teacher_student_ids(
    session: Session, org_id: str, teacher_id: int, *, extra_class_id: Optional[str] = None
) -> set[int]:
    """Học sinh khác nhau trong các lớp chưa lưu trữ của giáo viên. `extra_class_id`: tính thêm một lớp (lớp sắp mở lại)."""
    cond = ClassRoom.archived == False  # noqa: E712
    if extra_class_id is not None:
        cond = cond | (ClassRoom.id == extra_class_id)  # type: ignore[assignment]
    rows = session.exec(
        select(ClassMember.user_id)
        .join(ClassRoom, ClassRoom.id == ClassMember.class_id)  # type: ignore[arg-type]
        .where(ClassRoom.org_id == org_id, ClassRoom.teacher_id == teacher_id, cond)
        .distinct()
    ).all()
    return {int(x) for x in rows}


def teacher_student_counts(session: Session, org_id: str) -> dict[int, int]:
    """Số học sinh của MỌI giáo viên trong trường bằng một câu GROUP BY (cùng quy ước với `teacher_student_ids`)."""
    rows = session.exec(
        select(ClassRoom.teacher_id, func.count(func.distinct(ClassMember.user_id)))
        .join(ClassRoom, ClassRoom.id == ClassMember.class_id)  # type: ignore[arg-type]
        .where(ClassRoom.org_id == org_id, ClassRoom.archived == False)  # noqa: E712
        .group_by(ClassRoom.teacher_id)
    ).all()
    return {int(t): int(n) for t, n in rows}


def my_student_counts(session: Session, teacher_id: int) -> dict[str, int]:
    """Số học sinh của MỘT giáo viên theo từng trường (trang Lớp tôi dạy), một câu GROUP BY."""
    rows = session.exec(
        select(ClassRoom.org_id, func.count(func.distinct(ClassMember.user_id)))
        .join(ClassRoom, ClassRoom.id == ClassMember.class_id)  # type: ignore[arg-type]
        .where(ClassRoom.teacher_id == teacher_id, ClassRoom.archived == False)  # noqa: E712
        .group_by(ClassRoom.org_id)
    ).all()
    return {str(o): int(n) for o, n in rows}


def teacher_full_message(org: Org) -> str:
    return (
        f"Trung tâm đã dùng hết {org.teacher_limit} suất giáo viên của gói. "
        "Liên hệ Aurora để mở rộng gói, hoặc gỡ một giáo viên không còn dạy."
    )


def students_full_message(org: Org) -> str:
    return (
        f"Giáo viên của lớp này đã đủ {org.students_per_teacher} học sinh theo gói của trung tâm. "
        "Liên hệ giáo viên hoặc trung tâm để được mở thêm chỗ."
    )


def ensure_teacher_seat(session: Session, org: Org, user_id: int) -> None:
    """Chặn (409) nếu `user_id` chưa chiếm suất giáo viên mà trường đã hết suất. Gọi SAU `lock_org_seats`."""
    if not org.teacher_limit:
        return
    seats = teacher_seat_ids(session, org.id)
    if user_id not in seats and len(seats) >= org.teacher_limit:
        raise HTTPException(status.HTTP_409_CONFLICT, teacher_full_message(org))


def org_to_dict(
    org: Org,
    *,
    member_count: Optional[int] = None,
    my_role: Optional[str] = None,
    teacher_count: Optional[int] = None,
) -> dict:
    return {
        "id": org.id,
        "name": org.name,
        "contactEmail": org.contact_email,
        "planCode": org.plan_code,
        "seatLimit": org.seat_limit,
        "teacherLimit": org.teacher_limit,
        "studentsPerTeacher": org.students_per_teacher,
        "uploadQuotaMonthly": org.upload_quota_monthly,
        "teacherCount": teacher_count,
        "termStart": iso_utc(org.term_start),
        "termEnd": iso_utc(org.term_end),
        "note": org.note,
        "memberCount": member_count,
        "myRole": my_role,
        "active": org.term_start <= utcnow() <= org.term_end,
        "createdAt": iso_utc(org.created_at),
    }


def find_user_by_email(session: Session, email: str) -> User:
    user = session.exec(select(User).where(User.email == email.strip().lower())).first()
    if user is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Chưa có tài khoản nào dùng email này. Người đó cần đăng ký trước."
        )
    return user


def as_naive(dt: Optional[datetime]) -> Optional[datetime]:
    from app.models import to_utc_naive

    return to_utc_naive(dt) if dt is not None else None

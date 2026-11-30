"""Chống N+1: số câu SQL của mỗi endpoint quản trị KHÔNG được tăng theo số dòng dữ liệu.

Cách đo: đếm câu lệnh qua sự kiện `before_cursor_execute` của engine, với cùng một request ở hai cỡ dữ liệu (ít và
nhiều). Số câu phải bằng nhau. Rà soát 2026-10-25 (user yêu cầu "review nghiêm túc N+1"): `GET /orgs` đếm thành viên
cho TỪNG trường (1 + N câu) và với người không phải admin còn `session.get(Org)` cho từng trường (1 + 2N câu).
"""

from __future__ import annotations

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import Session, select

from app.auth import hash_password
from app.models import CopyrightReport, Feedback, Org, OrgMember, Payment, SongRecord, User, utcnow
from tests.conftest import admin_token, bearer, register

_seq = {"n": 0}


def _next() -> int:
    _seq["n"] += 1
    return _seq["n"]


def _seed(client: TestClient, rows: int, member_email: str | None = None) -> None:
    """Thêm `rows` dòng vào mọi bảng mà trang quản trị liệt kê, mỗi dòng gắn với một người dùng mới."""
    with Session(client.app.state.engine) as s:  # type: ignore[attr-defined]
        member = s.exec(select(User).where(User.email == member_email)).one() if member_email else None
        for _ in range(rows):
            i = _next()
            u = User(email=f"seed{i}@example.com", password_hash=hash_password("matkhau123"))
            s.add(u)
            s.flush()
            song = SongRecord(
                id=f"seed-song-{i}", owner_id=u.id, title=f"Bai {i}", source="midi", data={},
                publish_state="pending", publish_requested_at=utcnow(),
            )
            s.add(song)
            org = Org(name=f"Truong {i}", term_end=utcnow() + timedelta(days=30), created_by=u.id)
            s.add(org)
            s.flush()
            s.add(OrgMember(org_id=org.id, user_id=u.id, role="owner"))
            if member is not None:
                s.add(OrgMember(org_id=org.id, user_id=member.id, role="student"))
            s.add(Payment(order_code=10_000_000 + i, user_id=u.id, plan_code="premium_1m", amount=69_000, status="paid",
                          paid_at=utcnow()))
            s.add(Feedback(user_id=u.id, rating=1 + i % 5, tags=["de-dung"], comment="ok"))
            s.add(CopyrightReport(song_id=song.id, song_title=song.title, name="A", email=f"r{i}@example.com", reason="x"))
            s.add(CopyrightReport(song_id=song.id, song_title=song.title, name="B", email=f"d{i}@example.com", reason="y",
                                  status="rejected", resolved_at=utcnow()))
        s.commit()


def _queries(client: TestClient, path: str, headers: dict) -> int:
    engine = client.app.state.engine  # type: ignore[attr-defined]
    seen: list[str] = []

    def before(conn, cursor, statement, parameters, context, executemany):  # noqa: ANN001
        seen.append(statement)

    event.listen(engine, "before_cursor_execute", before)
    try:
        r = client.get(path, headers=headers)
        assert r.status_code == 200, (path, r.status_code, r.text[:200])
    finally:
        event.remove(engine, "before_cursor_execute", before)
    return len(seen)


ADMIN_PATHS = [
    "/api/admin/overview",
    "/api/admin/users?limit=200",
    "/api/admin/payments?limit=200",
    "/api/admin/moderation",
    "/api/admin/feedback?limit=200",
    "/api/orgs?limit=500",
]


# Số câu SQL ĐO ĐƯỢC 2026-10-25 sau khi tối ưu (gồm câu xác thực người dùng). Code cũ: feedback 8, /orgs 2 + số trường.
TRAN = {
    "/api/admin/overview": 2,
    "/api/admin/users?limit=200": 8,
    "/api/admin/payments?limit=200": 4,
    "/api/admin/moderation": 6,
    "/api/admin/feedback?limit=200": 5,
    # 2026-11-17: +2 câu cố định đếm suất giáo viên của mọi trường (org_teacher_counts), vẫn không N+1.
    "/api/orgs?limit=500": 5,
}


@pytest.mark.parametrize("path", ADMIN_PATHS)
def test_admin_khong_truy_van_theo_tung_dong(client: TestClient, path: str):
    admin = bearer(admin_token(client))
    _seed(client, 3)
    it = _queries(client, path, admin)
    _seed(client, 15)
    nhieu = _queries(client, path, admin)
    assert nhieu == it, f"{path}: số câu SQL tăng theo số dòng ({it} -> {nhieu}), có N+1"
    assert nhieu <= TRAN[path], f"{path}: {nhieu} câu SQL, nhiều hơn mức đã đo ({TRAN[path]})"


def test_danh_sach_truong_cua_thanh_vien_khong_n_cong_1(client: TestClient):
    """Người không phải admin xem các trường mình tham gia (trang Lớp học gọi endpoint này)."""
    token = register(client, "hocsinh@example.com")
    _seed(client, 2, member_email="hocsinh@example.com")
    it = _queries(client, "/api/orgs", bearer(token))
    _seed(client, 10, member_email="hocsinh@example.com")
    nhieu = _queries(client, "/api/orgs", bearer(token))
    assert nhieu == it, f"/api/orgs (thành viên): số câu SQL tăng theo số trường ({it} -> {nhieu})"
    assert nhieu <= 6  # 4 + 2 câu đếm suất giáo viên (2026-11-17)
    data = client.get("/api/orgs", headers=bearer(token)).json()
    assert len(data) == 12
    assert all(o["memberCount"] == 2 and o["myRole"] == "student" for o in data)

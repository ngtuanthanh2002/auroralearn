"""Hạn mức gói B2B (khách chốt 2026-11-17): tối đa 5 giáo viên mỗi gói, mỗi giáo viên tối đa 20 học sinh.

Quy ước ở services/classes.py: học sinh đếm KHÁC NHAU trên mọi lớp chưa lưu trữ của giáo viên; quản trị trường chỉ
chiếm suất giáo viên khi đang có lớp; vào lớp bằng mã là thành học sinh của trường (hưởng gói Education).
"""

from __future__ import annotations

from datetime import timedelta

from fastapi.testclient import TestClient

from tests.conftest import admin_token, bearer, register
from tests.test_classes import NOW, add_member, iso


def make_org(client: TestClient, admin: str, **limits) -> dict:
    body = {
        "name": "Trường thử",
        "termStart": iso(NOW - timedelta(days=1)),
        "termEnd": iso(NOW + timedelta(days=30)),
        **limits,
    }
    r = client.post("/api/orgs", json=body, headers=bearer(admin))
    assert r.status_code == 201, r.text
    return r.json()


def new_class(client: TestClient, token: str, org_id: str, name: str = "Lớp") -> dict:
    r = client.post("/api/classes", json={"orgId": org_id, "name": name}, headers=bearer(token))
    assert r.status_code == 201, r.text
    return r.json()


def join(client: TestClient, token: str, code: str):
    return client.post("/api/classes/join", json={"joinCode": code}, headers=bearer(token))


def add_teacher_raw(client: TestClient, admin: str, org_id: str, email: str):
    return client.post(f"/api/orgs/{org_id}/members", json={"email": email, "role": "teacher"}, headers=bearer(admin))


def test_mac_dinh_goi_la_5_giao_vien_20_hoc_sinh(client: TestClient):
    admin = admin_token(client)
    org = make_org(client, admin)
    assert org["teacherLimit"] == 5
    assert org["studentsPerTeacher"] == 20
    assert org["teacherCount"] == 0


def test_giao_vien_thu_6_bi_chan(client: TestClient):
    admin = admin_token(client)
    org = make_org(client, admin)
    for i in range(5):
        register(client, f"gv{i}@example.com")
        add_member(client, admin, org["id"], f"gv{i}@example.com", "teacher")
    register(client, "gv5@example.com")
    r = add_teacher_raw(client, admin, org["id"], "gv5@example.com")
    assert r.status_code == 409
    assert "5 suất giáo viên" in r.json()["detail"]
    # Thêm làm học sinh vẫn được, nhưng nâng lên giáo viên thì bị chặn
    add_member(client, admin, org["id"], "gv5@example.com", "student")
    assert add_teacher_raw(client, admin, org["id"], "gv5@example.com").status_code == 409
    # Giáo viên đã có thì gửi lại cùng vai trò không bị tính thêm
    assert add_teacher_raw(client, admin, org["id"], "gv0@example.com").status_code in (200, 201)
    assert client.get(f"/api/orgs/{org['id']}", headers=bearer(admin)).json()["teacherCount"] == 5
    listing = client.get("/api/orgs", headers=bearer(admin)).json()
    assert next(o for o in listing if o["id"] == org["id"])["teacherCount"] == 5


def test_quan_tri_truong_chi_chiem_suat_khi_mo_lop(client: TestClient):
    admin = admin_token(client)
    org = make_org(client, admin, teacherLimit=1)
    owner = register(client, "ql@example.com")
    add_member(client, admin, org["id"], "ql@example.com", "owner")
    register(client, "gv@example.com")
    add_member(client, admin, org["id"], "gv@example.com", "teacher")  # quản trị chưa dạy -> còn suất
    r = client.post("/api/classes", json={"orgId": org["id"], "name": "Lớp"}, headers=bearer(owner))
    assert r.status_code == 409  # mở lớp thì cần một suất, mà đã hết


def test_hoc_sinh_vuot_han_muc_bi_chan_va_hoc_2_lop_chi_tinh_1(client: TestClient):
    admin = admin_token(client)
    org = make_org(client, admin, studentsPerTeacher=3)
    teacher = register(client, "gv@example.com")
    add_member(client, admin, org["id"], "gv@example.com", "teacher")
    a = new_class(client, teacher, org["id"], "Lớp A")
    b = new_class(client, teacher, org["id"], "Lớp B")
    hs = [register(client, f"hs{i}@example.com") for i in range(4)]
    for t in hs[:2]:
        assert join(client, t, a["joinCode"]).status_code == 200
    assert join(client, hs[0], b["joinCode"]).status_code == 200  # học 2 lớp cùng giáo viên: vẫn 2 người
    assert join(client, hs[2], b["joinCode"]).status_code == 200  # người thứ 3
    r = join(client, hs[3], b["joinCode"])
    assert r.status_code == 409
    assert "đã đủ 3 học sinh" in r.json()["detail"]
    # Học sinh đã có vẫn vào thêm lớp khác của giáo viên được
    assert join(client, hs[1], b["joinCode"]).status_code == 200
    detail = client.get(f"/api/classes/{a['id']}", headers=bearer(teacher)).json()
    assert detail["teacherStudentCount"] == 3
    assert detail["studentsPerTeacher"] == 3
    listing = client.get("/api/classes", headers=bearer(teacher)).json()
    assert all(c["teacherStudentCount"] == 3 for c in listing["teaching"])
    members = client.get(f"/api/orgs/{org['id']}/members", headers=bearer(admin)).json()
    assert next(m for m in members if m["email"] == "gv@example.com")["studentCount"] == 3
    # Học sinh không thấy số liệu hạn mức của giáo viên
    student_view = client.get(f"/api/classes/{a['id']}", headers=bearer(hs[0])).json()
    assert "teacherStudentCount" not in student_view


def test_han_muc_tinh_rieng_tung_giao_vien(client: TestClient):
    admin = admin_token(client)
    org = make_org(client, admin, studentsPerTeacher=1)
    t1 = register(client, "gv1@example.com")
    t2 = register(client, "gv2@example.com")
    for e in ("gv1@example.com", "gv2@example.com"):
        add_member(client, admin, org["id"], e, "teacher")
    c1 = new_class(client, t1, org["id"])
    c2 = new_class(client, t2, org["id"])
    s1 = register(client, "hs1@example.com")
    s2 = register(client, "hs2@example.com")
    assert join(client, s1, c1["joinCode"]).status_code == 200
    assert join(client, s2, c1["joinCode"]).status_code == 409
    assert join(client, s2, c2["joinCode"]).status_code == 200


def test_luu_tru_lop_tra_cho_mo_lai_phai_con_cho(client: TestClient):
    admin = admin_token(client)
    org = make_org(client, admin, studentsPerTeacher=1)
    teacher = register(client, "gv@example.com")
    add_member(client, admin, org["id"], "gv@example.com", "teacher")
    a = new_class(client, teacher, org["id"], "A")
    b = new_class(client, teacher, org["id"], "B")
    s1 = register(client, "hs1@example.com")
    s2 = register(client, "hs2@example.com")
    assert join(client, s1, a["joinCode"]).status_code == 200
    assert join(client, s2, b["joinCode"]).status_code == 409
    assert client.put(f"/api/classes/{a['id']}", json={"archived": True}, headers=bearer(teacher)).status_code == 200
    assert join(client, s2, b["joinCode"]).status_code == 200
    r = client.put(f"/api/classes/{a['id']}", json={"archived": False}, headers=bearer(teacher))
    assert r.status_code == 409


def test_vao_lop_thanh_hoc_sinh_truong_huong_education(client: TestClient):
    admin = admin_token(client)
    org = make_org(client, admin)
    teacher = register(client, "gv@example.com")
    add_member(client, admin, org["id"], "gv@example.com", "teacher")
    room = new_class(client, teacher, org["id"])
    s = register(client, "hs@example.com")
    assert join(client, s, room["joinCode"]).status_code == 200
    ent = client.get("/api/billing/me", headers=bearer(s)).json()["entitlement"]
    assert ent["tier"] == "education"
    members = client.get(f"/api/orgs/{org['id']}/members", headers=bearer(admin)).json()
    assert any(m["email"] == "hs@example.com" and m["role"] == "student" for m in members)


def test_ha_han_muc_giu_nguoi_cu(client: TestClient):
    admin = admin_token(client)
    org = make_org(client, admin)
    teacher = register(client, "gv@example.com")
    add_member(client, admin, org["id"], "gv@example.com", "teacher")
    room = new_class(client, teacher, org["id"])
    toks = [register(client, f"hs{i}@example.com") for i in range(3)]
    for t in toks[:2]:
        assert join(client, t, room["joinCode"]).status_code == 200
    r = client.put(f"/api/orgs/{org['id']}", json={"studentsPerTeacher": 1}, headers=bearer(admin))
    assert r.status_code == 200 and r.json()["studentsPerTeacher"] == 1
    assert len(client.get(f"/api/classes/{room['id']}/students", headers=bearer(teacher)).json()) == 2
    assert join(client, toks[2], room["joinCode"]).status_code == 409
    # 0 = không giới hạn
    client.put(f"/api/orgs/{org['id']}", json={"studentsPerTeacher": 0}, headers=bearer(admin))
    assert join(client, toks[2], room["joinCode"]).status_code == 200

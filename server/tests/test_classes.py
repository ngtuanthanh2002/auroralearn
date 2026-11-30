"""Tổ chức (trường), lớp học, giao bài và ghi nhận kết quả tự động."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from tests.conftest import admin_token, bearer, register, song_payload


def iso(dt: datetime) -> str:
    return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")


NOW = datetime.now(timezone.utc).replace(tzinfo=None)


def make_org(client: TestClient, admin: str, *, days_from=-1, days_to=120, seat_limit=0) -> dict:
    r = client.post(
        "/api/orgs",
        json={
            "name": "Đại học FPT",
            "contactEmail": "daotao@fpt.test",
            "seatLimit": seat_limit,
            "termStart": iso(NOW + timedelta(days=days_from)),
            "termEnd": iso(NOW + timedelta(days=days_to)),
        },
        headers=bearer(admin),
    )
    assert r.status_code == 201, r.text
    return r.json()


def add_member(client: TestClient, admin: str, org_id: str, email: str, role: str) -> None:
    r = client.post(
        f"/api/orgs/{org_id}/members", json={"email": email, "role": role}, headers=bearer(admin)
    )
    assert r.status_code in (200, 201), r.text


def make_song(client: TestClient, token: str, title: str = "Bài luyện") -> str:
    r = client.post("/api/songs?rightsConfirmed=true", json=song_payload(title=title), headers=bearer(token))
    assert r.status_code == 201, r.text
    return r.json()["id"]


def session_payload(song_id: str, **over) -> dict:
    body = {
        "songId": song_id,
        "difficulty": "easy",
        "mode": "play",
        "tempoFactor": 1.0,
        "hand": "both",
        "inputSource": "midi",
        "startedAt": iso(NOW),
        "durationSec": 30.0,
        "rangeStart": 0.0,
        "rangeEnd": 8.0,
        "result": {
            "overall": 92.0,
            "noteAccuracy": 0.95,
            "precision": 0.95,
            "f1": 0.95,
            "timing": {
                "count": 8,
                "meanOffset": 0.01,
                "meanAbsOffset": 0.02,
                "stdOffset": 0.01,
                "driftSlope": 0.0,
                "onTimeRatio": 0.9,
            },
        },
        "noteEvents": [],
    }
    result_over = over.pop("result", None)
    body.update(over)
    if result_over:
        body["result"].update(result_over)
    return body


def setup_lop(client: TestClient):
    """Dựng sẵn: trường, giáo viên, 2 học sinh, một lớp đã có học sinh vào."""
    admin = admin_token(client)
    teacher = register(client, "gv@example.com")
    s1 = register(client, "hs1@example.com")
    s2 = register(client, "hs2@example.com")
    org = make_org(client, admin, seat_limit=0)
    for email, role in (("gv@example.com", "teacher"), ("hs1@example.com", "student"), ("hs2@example.com", "student")):
        add_member(client, admin, org["id"], email, role)
    room = client.post(
        "/api/classes", json={"orgId": org["id"], "name": "Piano cơ bản K19"}, headers=bearer(teacher)
    ).json()
    for token in (s1, s2):
        r = client.post("/api/classes/join", json={"joinCode": room["joinCode"]}, headers=bearer(token))
        assert r.status_code == 200, r.text
    return admin, teacher, s1, s2, org, room


# --- Tổ chức --------------------------------------------------------------


def test_chi_admin_tao_duoc_to_chuc(client: TestClient):
    token = register(client)
    r = client.post(
        "/api/orgs",
        json={"name": "Trường lậu", "termStart": iso(NOW), "termEnd": iso(NOW + timedelta(days=10))},
        headers=bearer(token),
    )
    assert r.status_code == 403


def test_ki_hoc_phai_hop_le(client: TestClient):
    admin = admin_token(client)
    r = client.post(
        "/api/orgs",
        json={"name": "X", "termStart": iso(NOW), "termEnd": iso(NOW - timedelta(days=1))},
        headers=bearer(admin),
    )
    assert r.status_code == 422


def test_thanh_vien_truong_duoc_quyen_education(client: TestClient):
    admin = admin_token(client)
    token = register(client, "sv@example.com")
    org = make_org(client, admin)
    assert client.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]["tier"] == "free"
    add_member(client, admin, org["id"], "sv@example.com", "student")
    ent = client.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]
    assert ent["tier"] == "education"
    assert ent["source"] == "org"
    assert ent["org"]["name"] == "Đại học FPT"
    assert ent["limits"]["canTeach"] is False


def test_giao_vien_duoc_quyen_day(client: TestClient):
    admin = admin_token(client)
    token = register(client, "gv@example.com")
    org = make_org(client, admin)
    add_member(client, admin, org["id"], "gv@example.com", "teacher")
    assert client.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]["limits"]["canTeach"] is True


def test_ki_hoc_het_han_thi_mat_quyen(client: TestClient):
    admin = admin_token(client)
    token = register(client, "sv@example.com")
    org = make_org(client, admin, days_from=-60, days_to=-1)
    add_member(client, admin, org["id"], "sv@example.com", "student")
    assert client.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]["tier"] == "free"


def test_het_cho_theo_hop_dong(client: TestClient):
    admin = admin_token(client)
    register(client, "a@example.com")
    register(client, "b@example.com")
    org = make_org(client, admin, seat_limit=1)
    add_member(client, admin, org["id"], "a@example.com", "student")
    r = client.post(
        f"/api/orgs/{org['id']}/members", json={"email": "b@example.com", "role": "student"}, headers=bearer(admin)
    )
    assert r.status_code == 409
    assert "hết" in r.json()["detail"]


def test_them_thanh_vien_chua_co_tai_khoan(client: TestClient):
    admin = admin_token(client)
    org = make_org(client, admin)
    r = client.post(
        f"/api/orgs/{org['id']}/members", json={"email": "chua@example.com", "role": "student"}, headers=bearer(admin)
    )
    assert r.status_code == 404
    assert "đăng ký" in r.json()["detail"]


# --- Lớp học --------------------------------------------------------------


def test_nguoi_ngoai_truong_khong_tao_duoc_lop(client: TestClient):
    admin = admin_token(client)
    org = make_org(client, admin)
    token = register(client, "la@example.com")
    r = client.post("/api/classes", json={"orgId": org["id"], "name": "Lớp lậu"}, headers=bearer(token))
    assert r.status_code == 403


def test_hoc_sinh_khong_tao_duoc_lop(client: TestClient):
    admin = admin_token(client)
    token = register(client, "hs@example.com")
    org = make_org(client, admin)
    add_member(client, admin, org["id"], "hs@example.com", "student")
    r = client.post("/api/classes", json={"orgId": org["id"], "name": "Lớp"}, headers=bearer(token))
    assert r.status_code == 403


def test_tao_lop_va_hoc_sinh_vao_bang_ma(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    assert len(room["joinCode"]) == 6
    detail = client.get(f"/api/classes/{room['id']}", headers=bearer(teacher)).json()
    assert detail["studentCount"] == 2
    assert detail["joinCode"] == room["joinCode"]
    # Học sinh KHÔNG được thấy mã lớp
    hs_view = client.get(f"/api/classes/{room['id']}", headers=bearer(s1)).json()
    assert "joinCode" not in hs_view


def test_ma_lop_sai(client: TestClient):
    _, _, s1, _, _, _ = setup_lop(client)
    assert client.post("/api/classes/join", json={"joinCode": "XXXXXX"}, headers=bearer(s1)).status_code == 404


def test_danh_sach_lop_tach_day_va_hoc(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    gv = client.get("/api/classes", headers=bearer(teacher)).json()
    assert [c["id"] for c in gv["teaching"]] == [room["id"]] and gv["studying"] == []
    hs = client.get("/api/classes", headers=bearer(s1)).json()
    assert [c["id"] for c in hs["studying"]] == [room["id"]] and hs["teaching"] == []


def test_nguoi_ngoai_lop_khong_xem_duoc(client: TestClient):
    _, _, _, _, _, room = setup_lop(client)
    other = register(client, "ngoai@example.com")
    assert client.get(f"/api/classes/{room['id']}", headers=bearer(other)).status_code == 403


def test_giao_vien_xoa_hoc_sinh_khoi_lop(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    students = client.get(f"/api/classes/{room['id']}/students", headers=bearer(teacher)).json()
    uid = [s for s in students if s["email"] == "hs1@example.com"][0]["userId"]
    assert client.delete(f"/api/classes/{room['id']}/students/{uid}", headers=bearer(teacher)).status_code == 204
    assert client.get(f"/api/classes/{room['id']}", headers=bearer(teacher)).json()["studentCount"] == 1


# --- Giao bài và chấm ------------------------------------------------------


def test_giao_bai_rieng_tu_hoc_sinh_van_mo_duoc(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher)
    # Bài riêng tư: học sinh chưa được giao thì không đọc được
    assert client.get(f"/api/songs/{song_id}", headers=bearer(s1)).status_code == 404
    r = client.post(
        f"/api/classes/{room['id']}/assignments",
        json={"songId": song_id, "title": "Tuần 1", "difficulty": "easy", "targetScore": 80, "minTempo": 0.8},
        headers=bearer(teacher),
    )
    assert r.status_code == 201, r.text
    assert client.get(f"/api/songs/{song_id}", headers=bearer(s1)).status_code == 200


def test_buoi_tap_dat_yeu_cau_duoc_ghi_nhan(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher)
    assignment = client.post(
        f"/api/classes/{room['id']}/assignments",
        json={"songId": song_id, "title": "Tuần 1", "difficulty": "easy", "targetScore": 80, "minTempo": 0.8},
        headers=bearer(teacher),
    ).json()

    r = client.post("/api/sessions", json=session_payload(song_id), headers=bearer(s1))
    assert r.status_code == 201, r.text
    assert r.json()["assignmentsUpdated"] == [assignment["id"]]

    mine = client.get("/api/classes/assignments/mine", headers=bearer(s1)).json()
    assert len(mine) == 1
    assert mine[0]["myResult"]["passed"] is True
    assert mine[0]["myResult"]["attempts"] == 1
    assert mine[0]["myResult"]["bestOverall"] == 92.0
    assert mine[0]["className"] == "Piano cơ bản K19"
    assert mine[0]["songTitle"] == "Bài luyện"


def test_khong_dat_thi_ghi_so_lan_thu_nhung_chua_dat(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher)
    client.post(
        f"/api/classes/{room['id']}/assignments",
        json={"songId": song_id, "title": "Tuần 1", "difficulty": "easy", "targetScore": 90, "minTempo": 1.0},
        headers=bearer(teacher),
    )
    # điểm thấp hơn yêu cầu
    client.post("/api/sessions", json=session_payload(song_id, result={"overall": 70.0}), headers=bearer(s1))
    # chậm hơn tốc độ tối thiểu
    client.post("/api/sessions", json=session_payload(song_id, tempoFactor=0.6), headers=bearer(s1))
    # sai độ khó
    client.post("/api/sessions", json=session_payload(song_id, difficulty="hard"), headers=bearer(s1))
    # chế độ chờ nốt (không đo được nhịp)
    client.post("/api/sessions", json=session_payload(song_id, mode="wait"), headers=bearer(s1))
    # chỉ luyện một đoạn ngắn
    client.post("/api/sessions", json=session_payload(song_id, rangeEnd=2.0), headers=bearer(s1))

    result = client.get("/api/classes/assignments/mine", headers=bearer(s1)).json()[0]["myResult"]
    assert result["attempts"] == 5
    assert result["passed"] is False
    assert result["bestOverall"] == 92.0  # vẫn ghi điểm cao nhất


def test_bang_theo_doi_co_ca_hoc_sinh_chua_luyen(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher)
    a = client.post(
        f"/api/classes/{room['id']}/assignments",
        json={"songId": song_id, "title": "Tuần 1"},
        headers=bearer(teacher),
    ).json()
    client.post("/api/sessions", json=session_payload(song_id), headers=bearer(s1))
    rows = client.get(
        f"/api/classes/{room['id']}/assignments/{a['id']}/results", headers=bearer(teacher)
    ).json()
    assert len(rows) == 2
    by_email = {r["studentEmail"]: r for r in rows}
    assert by_email["hs1@example.com"]["passed"] is True
    assert by_email["hs2@example.com"]["attempts"] == 0
    assert by_email["hs2@example.com"]["passed"] is False


def test_hoc_sinh_khong_xem_duoc_bang_theo_doi(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher)
    a = client.post(
        f"/api/classes/{room['id']}/assignments", json={"songId": song_id, "title": "T1"}, headers=bearer(teacher)
    ).json()
    r = client.get(f"/api/classes/{room['id']}/assignments/{a['id']}/results", headers=bearer(s1))
    assert r.status_code == 403


def test_giao_vien_ghi_nhan_xet(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher)
    a = client.post(
        f"/api/classes/{room['id']}/assignments", json={"songId": song_id, "title": "T1"}, headers=bearer(teacher)
    ).json()
    uid = client.get(f"/api/classes/{room['id']}/students", headers=bearer(teacher)).json()[0]["userId"]
    r = client.put(
        f"/api/classes/{room['id']}/assignments/{a['id']}/results/{uid}",
        json={"comment": "Tay trái còn chậm ở ô nhịp 3."},
        headers=bearer(teacher),
    )
    assert r.status_code == 200
    assert r.json()["teacherComment"] == "Tay trái còn chậm ở ô nhịp 3."
    mine = client.get("/api/classes/assignments/mine", headers=bearer(s1)).json()
    assert mine[0]["myResult"]["teacherComment"] == "Tay trái còn chậm ở ô nhịp 3."


def test_hoc_sinh_khong_tu_giao_bai(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher)
    r = client.post(
        f"/api/classes/{room['id']}/assignments", json={"songId": song_id, "title": "Tự giao"}, headers=bearer(s1)
    )
    assert r.status_code == 403


def test_luu_tru_bai_giao_thi_khong_con_trong_danh_sach(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher)
    a = client.post(
        f"/api/classes/{room['id']}/assignments", json={"songId": song_id, "title": "T1"}, headers=bearer(teacher)
    ).json()
    assert client.delete(
        f"/api/classes/{room['id']}/assignments/{a['id']}", headers=bearer(teacher)
    ).status_code == 204
    assert client.get("/api/classes/assignments/mine", headers=bearer(s1)).json() == []
    # bài vẫn còn khi xem cả bài đã lưu trữ
    rows = client.get(
        f"/api/classes/{room['id']}/assignments?includeArchived=true", headers=bearer(teacher)
    ).json()
    assert len(rows) == 1


def test_xoa_bai_hat_thi_xoa_luon_bai_giao(client: TestClient):
    _, teacher, s1, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher)
    client.post(
        f"/api/classes/{room['id']}/assignments", json={"songId": song_id, "title": "T1"}, headers=bearer(teacher)
    )
    client.post("/api/sessions", json=session_payload(song_id), headers=bearer(s1))
    assert client.delete(f"/api/songs/{song_id}", headers=bearer(teacher)).status_code == 204
    assert client.get("/api/classes/assignments/mine", headers=bearer(s1)).json() == []
    assert client.get(f"/api/classes/{room['id']}/assignments", headers=bearer(teacher)).json() == []


def test_sua_bai_giao(client: TestClient):
    _, teacher, _, _, _, room = setup_lop(client)
    song_id = make_song(client, teacher)
    a = client.post(
        f"/api/classes/{room['id']}/assignments", json={"songId": song_id, "title": "T1"}, headers=bearer(teacher)
    ).json()
    r = client.put(
        f"/api/classes/{room['id']}/assignments/{a['id']}",
        json={"title": "Tuần 1 (sửa)", "targetScore": 95, "difficulty": "normal"},
        headers=bearer(teacher),
    )
    assert r.status_code == 200
    body = r.json()
    assert body["title"] == "Tuần 1 (sửa)" and body["targetScore"] == 95 and body["difficulty"] == "normal"


# --- Rời trường / đổi vai trò (2026-09-21) --------------------------------


def test_giao_vien_bi_go_khoi_truong_mat_quyen_voi_lop_cu(client: TestClient):
    admin, teacher, s1, _, org, room = setup_lop(client)
    # Còn lớp đang hoạt động thì không hạ xuống học sinh được (giống khi gỡ khỏi trường).
    r = client.post(f"/api/orgs/{org['id']}/members", json={"email": "gv@example.com", "role": "student"}, headers=bearer(admin))
    assert r.status_code == 409, r.text
    assert client.put(f"/api/classes/{room['id']}", json={"archived": True}, headers=bearer(teacher)).status_code == 200
    gv_id = client.get("/api/auth/me", headers=bearer(teacher)).json()["id"]
    assert client.delete(f"/api/orgs/{org['id']}/members/{gv_id}", headers=bearer(admin)).status_code == 204

    # Trước đây giáo viên đã rời trường vẫn xem được học sinh và mở lại được lớp đã lưu trữ.
    assert client.get(f"/api/classes/{room['id']}", headers=bearer(teacher)).status_code == 403
    assert client.put(f"/api/classes/{room['id']}", json={"archived": False}, headers=bearer(teacher)).status_code == 403
    assert client.get("/api/classes", headers=bearer(teacher)).json()["teaching"] == []


def test_hoc_sinh_bi_go_khoi_truong_thi_roi_luon_lop(client: TestClient):
    admin, teacher, s1, s2, org, room = setup_lop(client)
    hs1_id = client.get("/api/auth/me", headers=bearer(s1)).json()["id"]
    assert client.delete(f"/api/orgs/{org['id']}/members/{hs1_id}", headers=bearer(admin)).status_code == 204
    assert client.get(f"/api/classes/{room['id']}", headers=bearer(s1)).status_code == 403
    assert client.get("/api/classes", headers=bearer(s1)).json()["studying"] == []
    # Học sinh còn lại không bị ảnh hưởng, sĩ số lớp giảm đúng 1.
    mine = client.get("/api/classes", headers=bearer(s2)).json()["studying"]
    assert len(mine) == 1 and mine[0]["studentCount"] == 1


def test_do_ma_lop_bi_chan_sau_nhieu_lan_sai(make_client, settings):
    settings.class_join_max_failures = 3
    client = make_client()
    token = register(client, "do-ma@example.com")
    for code in ("AAAAAA", "BBBBBB", "CCCCCC"):
        assert client.post("/api/classes/join", json={"joinCode": code}, headers=bearer(token)).status_code == 404
    r = client.post("/api/classes/join", json={"joinCode": "DDDDDD"}, headers=bearer(token))
    assert r.status_code == 429 and r.headers.get("Retry-After")

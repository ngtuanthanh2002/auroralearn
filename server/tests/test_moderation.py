"""Giảm rủi ro bản quyền (khách yêu cầu 2026-09-19): cam kết quyền khi tải lên, công khai phải qua admin duyệt,
báo vi phạm bản quyền và gỡ bài."""

from __future__ import annotations

from sqlmodel import Session

from app.models import CopyrightReport, SongRecord
from tests.conftest import admin_token, bearer, register, song_payload
from tests.test_import import make_midi_bytes
from tests.test_omr import PNG

REPORT = {
    "name": "Nguyễn Văn A",
    "email": "chusohuu@example.com",
    "reason": "Bản phối này là tác phẩm của tôi, chưa cho phép ai đăng lại trên mạng.",
    "evidenceUrl": "https://example.com/ban-goc",
}


def _new_song(client, token, **params) -> str:
    r = client.post("/api/songs", json=song_payload(), headers=bearer(token), params={"rightsConfirmed": True, **params})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _info(client, sid, token=None) -> dict:
    return client.get(f"/api/songs/{sid}/info", headers=bearer(token) if token else {}).json()


def _record(client, sid) -> SongRecord:
    with Session(client.app.state.engine) as s:
        return s.get(SongRecord, sid)


def _publish_approved(client, owner) -> str:
    sid = _new_song(client, owner, isPublic=True)
    r = client.post(f"/api/admin/songs/{sid}/moderate", json={"approve": True}, headers=bearer(admin_token(client)))
    assert r.status_code == 200, r.text
    return sid


# --- Cam kết quyền sử dụng ------------------------------------------------


def test_moi_duong_tai_len_deu_bat_buoc_cam_ket(client):
    token = register(client)
    h = bearer(token)
    assert client.post("/api/songs", json=song_payload(), headers=h).status_code == 422
    r = client.post("/api/songs/import", headers=h, files={"file": ("a.mid", make_midi_bytes(), "audio/midi")})
    assert r.status_code == 422 and "quyền sử dụng" in r.json()["detail"]
    r = client.post("/api/songs/analyze", headers=h, files={"file": ("a.mp3", b"ID3x", "audio/mpeg")})
    assert r.status_code == 422
    r = client.post("/api/songs/omr", headers=h, files=[("files", ("p.png", PNG, "image/png"))])
    assert r.status_code == 422
    # Không có yêu cầu nào lọt qua: không có bài, không có job
    assert client.get("/api/songs?mine=true", headers=h).json() == []
    assert client.get("/api/jobs", headers=h).json() == []


def test_luu_thoi_diem_cam_ket(client):
    token = register(client)
    sid = _new_song(client, token)
    assert _record(client, sid).rights_confirmed_at is not None


# --- Công khai phải qua duyệt --------------------------------------------


def test_nguoi_dung_chi_de_nghi_cong_khai_admin_duyet(client, mailbox):
    owner = register(client, "chubai@example.com")
    sid = _new_song(client, owner, isPublic=True)
    assert _info(client, sid, owner)["publishState"] == "pending"
    assert client.get("/api/songs").json() == []  # khách chưa thấy
    assert client.get(f"/api/songs/{sid}").status_code == 404

    admin = admin_token(client)
    queue = client.get("/api/admin/moderation", headers=bearer(admin)).json()
    assert [s["id"] for s in queue["pendingSongs"]] == [sid]
    assert queue["pendingSongs"][0]["ownerEmail"] == "chubai@example.com"
    assert queue["pendingSongs"][0]["rightsConfirmedAt"] is not None

    r = client.post(f"/api/admin/songs/{sid}/moderate", json={"approve": True}, headers=bearer(admin))
    assert r.status_code == 200 and r.json()["publishState"] == "public"
    assert [s["id"] for s in client.get("/api/songs").json()] == [sid]
    assert any(m.to_email == "chubai@example.com" and "publish-decision" in m.tags for m in mailbox.sent)
    # Duyệt lại bài không còn chờ duyệt -> 409
    assert client.post(f"/api/admin/songs/{sid}/moderate", json={"approve": True}, headers=bearer(admin)).status_code == 409


def test_admin_tu_choi_kem_ghi_chu(client):
    owner = register(client)
    sid = _new_song(client, owner, isPublic=True)
    admin = admin_token(client)
    client.post(f"/api/admin/songs/{sid}/moderate", json={"approve": False, "note": "Chưa rõ nguồn bản phối"}, headers=bearer(admin))
    info = _info(client, sid, owner)
    assert info["publishState"] == "rejected" and info["moderationNote"] == "Chưa rõ nguồn bản phối"
    assert info["isPublic"] is False
    # Bị từ chối thì vẫn đề nghị lại được
    r = client.post(f"/api/songs/{sid}/visibility", json={"public": True}, headers=bearer(owner))
    assert r.json()["publishState"] == "pending"


def test_nguoi_khac_khong_thay_ghi_chu_duyet(client):
    owner = register(client)
    sid = _publish_approved(client, owner)
    other = register(client, "khac@example.com")
    info = _info(client, sid, other)
    assert info["publishState"] == "public" and info["moderationNote"] is None


def test_sua_noi_dung_bai_da_duyet_thi_phai_duyet_lai(client):
    owner = register(client)
    sid = _publish_approved(client, owner)
    edited = song_payload(title="Đổi nội dung")
    r = client.put(f"/api/songs/{sid}", json=edited, headers=bearer(owner), params={"isPublic": True})
    assert r.status_code == 200
    assert _info(client, sid, owner)["publishState"] == "pending"
    assert client.get(f"/api/songs/{sid}").status_code == 404


def test_admin_sua_bai_khong_bi_duyet_lai(client):
    owner = register(client)
    sid = _publish_approved(client, owner)
    admin = admin_token(client)
    r = client.put(f"/api/songs/{sid}", json=song_payload(title="Admin sửa"), headers=bearer(admin))
    assert r.status_code == 200
    assert _info(client, sid, admin)["publishState"] == "public"


def test_chu_bai_rut_de_nghi_hoac_tat_cong_khai(client):
    owner = register(client)
    sid = _new_song(client, owner, isPublic=True)
    r = client.post(f"/api/songs/{sid}/visibility", json={"public": False}, headers=bearer(owner))
    assert r.json()["publishState"] == "private"
    sid2 = _publish_approved(client, owner)
    r = client.post(f"/api/songs/{sid2}/visibility", json={"public": False}, headers=bearer(owner))
    assert r.json()["publishState"] == "private" and r.json()["isPublic"] is False


def test_admin_cong_khai_ngay(client):
    admin = admin_token(client)
    sid = _new_song(client, admin)
    r = client.post(f"/api/songs/{sid}/visibility", json={"public": True}, headers=bearer(admin))
    assert r.json()["publishState"] == "public"
    assert client.get(f"/api/songs/{sid}").status_code == 200


def test_nguoi_khac_khong_doi_duoc_che_do(client):
    owner = register(client)
    sid = _publish_approved(client, owner)
    other = register(client, "khac@example.com")
    assert client.post(f"/api/songs/{sid}/visibility", json={"public": False}, headers=bearer(other)).status_code == 403


# --- Báo vi phạm bản quyền ------------------------------------------------


def test_khach_bao_vi_pham_admin_go_bai(client, mailbox):
    owner = register(client, "chubai@example.com")
    sid = _publish_approved(client, owner)
    r = client.post(f"/api/songs/{sid}/report", json=REPORT)
    assert r.status_code == 201 and r.json()["status"] == "open"
    # Báo lần hai cho cùng bài (người khác)
    r2 = client.post(f"/api/songs/{sid}/report", json={**REPORT, "email": "nguoi2@example.com"})
    assert r2.status_code == 201

    admin = admin_token(client)
    queue = client.get("/api/admin/moderation", headers=bearer(admin)).json()
    assert len(queue["openReports"]) == 2
    first = queue["openReports"][0]
    assert first["song"]["ownerEmail"] == "chubai@example.com" and first["evidenceUrl"] == REPORT["evidenceUrl"]

    r = client.post(f"/api/admin/reports/{first['id']}/resolve", json={"action": "remove", "note": "Chủ sở hữu có bằng chứng"}, headers=bearer(admin))
    assert r.status_code == 200 and r.json()["closed"] == 2  # đóng luôn báo cáo còn lại của cùng bài
    assert client.get(f"/api/songs/{sid}").status_code == 404
    info = _info(client, sid, owner)
    assert info["publishState"] == "removed" and info["moderationNote"] == "Chủ sở hữu có bằng chứng"
    # Chủ bài vẫn dùng riêng được, nhưng không đề nghị công khai lại được
    assert client.get(f"/api/songs/{sid}", headers=bearer(owner)).status_code == 200
    assert client.post(f"/api/songs/{sid}/visibility", json={"public": True}, headers=bearer(owner)).status_code == 409
    tags = [(m.to_email, m.tags[0]) for m in mailbox.sent]
    assert ("chubai@example.com", "copyright-takedown") in tags
    assert ("chusohuu@example.com", "copyright-report") in tags and ("nguoi2@example.com", "copyright-report") in tags
    assert client.get("/api/admin/overview", headers=bearer(admin)).json()["songs"]["openReports"] == 0


def test_admin_xoa_bai_bi_bao_giu_lai_bao_cao(client):
    owner = register(client)
    sid = _publish_approved(client, owner)
    rid = client.post(f"/api/songs/{sid}/report", json=REPORT).json()["id"]
    admin = admin_token(client)
    r = client.post(f"/api/admin/reports/{rid}/resolve", json={"action": "delete"}, headers=bearer(admin))
    assert r.status_code == 200
    assert _record(client, sid) is None
    with Session(client.app.state.engine) as s:
        report = s.get(CopyrightReport, rid)
        assert report.status == "deleted" and report.song_id is None and report.song_title
    recent = client.get("/api/admin/moderation", headers=bearer(admin)).json()["recentReports"]
    assert recent[0]["id"] == rid and recent[0]["song"] is None


def test_admin_bac_bao_cao_bai_giu_nguyen(client):
    owner = register(client)
    sid = _publish_approved(client, owner)
    rid = client.post(f"/api/songs/{sid}/report", json=REPORT).json()["id"]
    admin = admin_token(client)
    client.post(f"/api/admin/reports/{rid}/resolve", json={"action": "reject"}, headers=bearer(admin))
    assert client.get(f"/api/songs/{sid}").status_code == 200
    assert client.post(f"/api/admin/reports/{rid}/resolve", json={"action": "remove"}, headers=bearer(admin)).status_code == 409


def test_nguoi_dung_xoa_bai_van_giu_bao_cao(client):
    owner = register(client)
    sid = _publish_approved(client, owner)
    rid = client.post(f"/api/songs/{sid}/report", json=REPORT).json()["id"]
    assert client.delete(f"/api/songs/{sid}", headers=bearer(owner)).status_code == 204
    with Session(client.app.state.engine) as s:
        assert s.get(CopyrightReport, rid).song_id is None


def test_bao_cao_kiem_tra_du_lieu(client):
    owner = register(client)
    sid = _publish_approved(client, owner)
    assert client.post(f"/api/songs/{sid}/report", json={**REPORT, "email": "khong-phai-email"}).status_code == 422
    assert client.post(f"/api/songs/{sid}/report", json={**REPORT, "reason": "ngắn"}).status_code == 422
    r = client.post(f"/api/songs/{sid}/report", json={**REPORT, "evidenceUrl": "javascript:alert(1)"})
    assert r.status_code == 422


def test_khong_bao_duoc_bai_rieng_tu_cua_nguoi_khac(client):
    owner = register(client)
    sid = _new_song(client, owner)
    assert client.post(f"/api/songs/{sid}/report", json=REPORT).status_code == 404


def test_gioi_han_so_bao_cao_theo_ip(make_client, settings):
    settings.report_max_per_ip = 2
    client = make_client()
    owner = register(client)
    sid = _publish_approved(client, owner)
    for _ in range(2):
        assert client.post(f"/api/songs/{sid}/report", json=REPORT).status_code == 201
    r = client.post(f"/api/songs/{sid}/report", json=REPORT)
    assert r.status_code == 429 and "Retry-After" in r.headers


def test_chi_admin_vao_duoc_kiem_duyet(client):
    token = register(client)
    assert client.get("/api/admin/moderation", headers=bearer(token)).status_code == 403
    assert client.post("/api/admin/reports/1/resolve", json={"action": "reject"}, headers=bearer(token)).status_code == 403


def test_chi_chu_bai_tai_duoc_file_bai_cong_khai(client):
    owner = register(client)
    sid = _publish_approved(client, owner)
    other = register(client, "khac@example.com")
    for path in (f"/api/songs/{sid}/export.mid", f"/api/songs/{sid}/export.musicxml"):
        assert client.get(path).status_code == 403
        assert client.get(path, headers=bearer(other)).status_code == 403
        assert client.get(path, headers=bearer(owner)).status_code == 200
    # Bản nhạc hiển thị khi học vẫn mở cho người xem bài
    assert client.get(f"/api/songs/{sid}/export.musicxml", params={"difficulty": "easy"}).status_code == 200

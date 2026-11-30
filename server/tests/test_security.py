"""Test cho các biện pháp bảo vệ thêm ngày 2026-09-16 (sau rà soát toàn luồng).

Bao gồm: bootstrap admin không nâng quyền tài khoản lạ, chặn khóa JWT mặc định ở production,
ẩn email chủ bài với khách, giới hạn kích thước bài và tần suất phối lại, phân trang danh sách.
"""

from __future__ import annotations

import copy

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.config import DEV_JWT_SECRET, Settings
from app.main import check_production_secrets, create_app
from app.models import User
from tests.conftest import admin_token, ADMIN_EMAIL, ADMIN_PASSWORD, bearer, register, song_payload


def _users(app) -> list[User]:
    with Session(app.state.engine) as s:
        return list(s.exec(select(User)))


def test_admin_email_dang_ky_truoc_khong_duoc_nang_quyen(settings):
    """Người lạ đăng ký bằng ADMIN_EMAIL trước khi có admin: khởi động lại KHÔNG biến họ thành admin."""
    settings.admin_email = "nguoila@example.com"
    app = create_app(settings.model_copy(update={"admin_email": None, "admin_password": None}))
    with TestClient(app) as c:
        r = c.post("/api/auth/register", json={"email": "nguoila@example.com", "password": "password123"})
        assert r.status_code == 201

    app2 = create_app(settings.model_copy(update={"admin_email": "nguoila@example.com", "admin_password": "x" * 12}))
    with TestClient(app2) as c:
        token = c.post("/api/auth/login", json={"email": "nguoila@example.com", "password": "password123"}).json()[
            "accessToken"
        ]
        assert c.get("/api/auth/me", headers=bearer(token)).json()["isAdmin"] is False


def test_admin_promote_existing_bat_co_thi_nang_quyen(settings):
    base = settings.model_copy(update={"admin_email": None, "admin_password": None})
    app = create_app(base)
    with TestClient(app) as c:
        c.post("/api/auth/register", json={"email": "sep@example.com", "password": "password123"})

    promoted = settings.model_copy(
        update={"admin_email": "sep@example.com", "admin_password": "x" * 12, "admin_promote_existing": True}
    )
    with TestClient(create_app(promoted)) as c:
        token = c.post("/api/auth/login", json={"email": "sep@example.com", "password": "password123"}).json()[
            "accessToken"
        ]
        assert c.get("/api/auth/me", headers=bearer(token)).json()["isAdmin"] is True


def test_production_tu_choi_khoa_jwt_mac_dinh():
    prod = Settings(_env_file=None, environment="production", jwt_secret=DEV_JWT_SECRET)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        check_production_secrets(prod)
    # Khóa riêng thì chạy được
    check_production_secrets(prod.model_copy(update={"jwt_secret": "khoa-that-" + "y" * 40}))
    # Môi trường dev vẫn cho phép khóa mặc định (không chặn người mới chạy thử)
    check_production_secrets(Settings(_env_file=None, environment="development", jwt_secret=DEV_JWT_SECRET))


def test_khach_khong_thay_email_chu_bai(client):
    owner = register(client, "chubai@example.com")
    r = client.post("/api/songs", json=song_payload(), headers=bearer(owner), params={"isPublic": True, "rightsConfirmed": True})
    assert r.status_code == 201
    sid = r.json()["id"]
    admin = admin_token(client)
    ra = client.post(f"/api/admin/songs/{sid}/moderate", json={"approve": True}, headers=bearer(admin))
    assert ra.status_code == 200, ra.text

    khach = client.get("/api/songs").json()
    assert len(khach) == 1
    assert khach[0]["owner"] == {"id": 2}  # chỉ id, không có email
    assert khach[0]["canEdit"] is False

    cua_toi = client.get("/api/songs", headers=bearer(owner)).json()
    assert cua_toi[0]["owner"]["email"] == "chubai@example.com"
    assert cua_toi[0]["canEdit"] is True

    nguoi_khac = register(client, "nguoikhac@example.com")
    ho_thay = client.get("/api/songs", headers=bearer(nguoi_khac)).json()
    assert "email" not in ho_thay[0]["owner"]
    assert ho_thay[0]["canEdit"] is False


def test_bai_qua_nhieu_not_bi_tu_choi(make_client, settings):
    settings.max_song_notes = 20
    client = make_client()
    token = register(client)
    big = copy.deepcopy(song_payload())
    big["tracks"][0]["notes"] = [
        {"id": f"n{i}", "midi": 60, "start": i * 0.1, "duration": 0.1, "velocity": 0.8} for i in range(50)
    ]
    for path, kwargs in (
        ("/api/songs?rightsConfirmed=true", {"headers": bearer(token)}),
        ("/api/songs/rearrange", {}),
    ):
        r = client.post(path, json=big, **kwargs)
        assert r.status_code == 413, (path, r.text)
        assert "vượt giới hạn 20" in r.json()["detail"]


def test_phoi_lai_chan_theo_ip_khi_chua_dang_nhap(make_client, settings):
    settings.rearrange_max_per_ip = 2
    client = make_client()
    payload = song_payload()
    assert client.post("/api/songs/rearrange", json=payload).status_code == 200
    assert client.post("/api/songs/rearrange", json=payload).status_code == 200
    blocked = client.post("/api/songs/rearrange", json=payload)
    assert blocked.status_code == 429
    assert blocked.headers.get("Retry-After")
    # Đã đăng nhập thì không bị chặn theo IP
    token = register(client)
    assert client.post("/api/songs/rearrange", json=payload, headers=bearer(token)).status_code == 200


def test_phan_trang_danh_sach_bai(client):
    token = register(client)
    ids = []
    for i in range(5):
        r = client.post("/api/songs?rightsConfirmed=true", json=song_payload(title=f"Bài {i}"), headers=bearer(token))
        ids.append(r.json()["id"])
    trang1 = client.get("/api/songs", headers=bearer(token), params={"limit": 2}).json()
    trang2 = client.get("/api/songs", headers=bearer(token), params={"limit": 2, "offset": 2}).json()
    assert len(trang1) == 2 and len(trang2) == 2
    assert {s["id"] for s in trang1} & {s["id"] for s in trang2} == set()
    assert client.get("/api/songs", headers=bearer(token), params={"limit": 999}).json().__len__() == 5


def test_sua_bai_dat_so_phien_ban_theo_max(client):
    from app.models import SongVersion

    token = register(client)
    song = client.post("/api/songs?rightsConfirmed=true", json=song_payload(), headers=bearer(token)).json()
    sid = song["id"]
    for _ in range(3):
        assert client.put(f"/api/songs/{sid}", json=song, headers=bearer(token)).status_code == 200
    with Session(client.app.state.engine) as s:
        versions = sorted(v.version for v in s.exec(select(SongVersion).where(SongVersion.song_id == sid)))
    assert versions == [1, 2, 3]


def test_xoa_bai_xoa_luon_file_audio_goc(client, tmp_path):
    """Bài sinh từ job phân tích: xóa bài thì file audio người dùng tải lên cũng bị xóa."""
    from app.models import Job
    from app.services.jobs import complete_job_with_song

    token = register(client)
    storage = client.app.state.storage
    with Session(client.app.state.engine) as s:
        user = s.exec(select(User).where(User.email == "user@example.com")).one()
        job = Job(
            id="job-xoa",
            owner_id=user.id,
            title="Bài từ audio",
            status="running",
            input_key="jobs/job-xoa/input.mp3",
            input_ext=".mp3",
        )
        s.add(job)
        s.commit()
        storage.save_bytes("jobs/job-xoa/input.mp3", b"fake-audio")
        assert storage.exists("jobs/job-xoa/input.mp3")
        song = copy.deepcopy(song_payload())
        record = complete_job_with_song(s, storage, job, __import__("json").dumps(song).encode(), delete_input=False)
        song_id = record.id

    assert client.delete(f"/api/songs/{song_id}", headers=bearer(token)).status_code == 204
    assert not storage.exists("jobs/job-xoa/input.mp3")


def test_phan_tich_xong_thi_xoa_file_audio_goc(client):
    """`delete_input=True` (mặc định của server) xóa `jobs/{id}` ngay sau khi lưu bài."""
    import json

    from app.models import Job
    from app.services.jobs import complete_job_with_song

    register(client)
    storage = client.app.state.storage
    with Session(client.app.state.engine) as s:
        user = s.exec(select(User).where(User.email == "user@example.com")).one()
        job = Job(
            id="job-don",
            owner_id=user.id,
            title="Bài từ audio",
            status="running",
            input_key="jobs/job-don/input.mp3",
            input_ext=".mp3",
        )
        s.add(job)
        s.commit()
        storage.save_bytes("jobs/job-don/input.mp3", b"fake-audio")
        complete_job_with_song(s, storage, job, json.dumps(song_payload()).encode(), delete_input=True)
    assert not storage.exists("jobs/job-don/input.mp3")


def test_danh_sach_bai_khong_doc_cot_song_json(client):
    """GET /songs chỉ trả tiêu đề, độ dài... nên không được kéo cột `data` (Song JSON, khoảng 146 KB mỗi bài thật)."""
    from sqlalchemy import event

    token = register(client, "list@example.com")
    assert client.post("/api/songs", json=song_payload(), headers=bearer(token), params={"rightsConfirmed": "true"}).status_code == 201
    engine = client.app.state.engine
    seen: list[str] = []

    def before(conn, cursor, statement, parameters, context, executemany):  # noqa: ANN001
        seen.append(statement)

    event.listen(engine, "before_cursor_execute", before)
    try:
        r = client.get("/api/songs", headers=bearer(token))
        info = client.get(f"/api/songs/{r.json()[0]['id']}/info", headers=bearer(token))
    finally:
        event.remove(engine, "before_cursor_execute", before)
    assert r.status_code == 200 and len(r.json()) >= 1
    assert info.status_code == 200
    song_selects = [s for s in seen if "FROM core_piano_songs" in s]
    assert song_selects, seen
    for stmt in song_selects:
        assert "core_piano_songs.data" not in stmt, stmt


def test_bai_qua_dai_hoac_phach_qua_day_bi_tu_choi(client):
    """Số nốt ít nhưng một nốt ở giây 20.000 từng bắt /songs/rearrange (không cần đăng nhập) chạy 27 giây CPU."""
    far = copy.deepcopy(song_payload())
    far["tracks"][0]["notes"].append({"id": "xa", "midi": 60, "start": 20000.0, "duration": 0.5, "velocity": 0.8})
    r = client.post("/api/songs/rearrange", json=far)
    assert r.status_code == 413 and "giây" in r.json()["detail"], r.text

    dense = copy.deepcopy(song_payload())
    dense["beats"] = [i * 0.05 for i in range(160)]
    r = client.post("/api/songs/rearrange", json=dense)
    assert r.status_code == 422 and "phách" in r.json()["detail"], r.text


def test_so_chi_nhip_sai_bi_tu_choi_truoc_khi_luu(client):
    """(4, 0) trước đây lưu được, rồi mọi lần xuất MusicXML của bài chia cho 0."""
    token = register(client)
    bad = song_payload()
    bad["meta"]["timeSignature"] = [4, 0]
    assert client.post("/api/songs?rightsConfirmed=true", json=bad, headers=bearer(token)).status_code == 422
    bad["meta"]["timeSignature"] = [0, 4]
    assert client.post("/api/songs/rearrange", json=bad).status_code == 422


def test_file_midi_co_not_qua_xa_bi_tu_choi_truoc_khi_dung_bai(client):
    import io

    import pretty_midi

    pm = pretty_midi.PrettyMIDI(initial_tempo=120.0)
    inst = pretty_midi.Instrument(program=0)
    inst.notes.append(pretty_midi.Note(velocity=80, pitch=60, start=0.0, end=0.5))
    inst.notes.append(pretty_midi.Note(velocity=80, pitch=62, start=20000.0, end=20000.5))
    pm.instruments.append(inst)
    buf = io.BytesIO()
    pm.write(buf)
    token = register(client)
    r = client.post(
        "/api/songs/import",
        files={"file": ("xa.mid", buf.getvalue(), "audio/midi")},
        data={"rightsConfirmed": "true"},
        headers=bearer(token),
    )
    assert r.status_code == 413, r.text

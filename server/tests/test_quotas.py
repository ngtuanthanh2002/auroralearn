"""Hạn mức theo file gói dịch vụ khách gửi 2026-11-19 (xem app/services/billing.py).

Mỗi test ứng với một câu trong file của khách hoặc một đề xuất user đã duyệt cùng ngày.
"""

from __future__ import annotations

import json
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.main import create_app
from app.models import ChatMessage, Job, PlanPeriod, PracticeSession, SongRecord, User, utcnow
from app.services import billing, reminders
from tests.conftest import admin_token, bearer, register, song_payload
from tests.test_classes import add_member, make_org


@pytest.fixture
def qclient(settings, mailbox):
    """Cấu hình như production (Free 0 lượt phân tích), hạn mức nhỏ để test nhanh."""
    configured = settings.model_copy(
        update={
            "free_audio_jobs": 0,
            "premium_1m_uploads": 2,
            "premium_1m_chat": 2,
            "chat_trial_quota": 2,
            "gemini_api_key": None,
        }
    )
    app = create_app(configured, probe=lambda path: 12.5, email_sender=mailbox)
    with TestClient(app) as client:
        yield client


def analyze(client: TestClient, token: str):
    return client.post(
        "/api/songs/analyze",
        files={"file": ("bai.mp3", b"\x00" * 64, "audio/mpeg")},
        data={"rightsConfirmed": "true"},
        headers=bearer(token),
    )


def grant(client: TestClient, email: str, plan: str) -> None:
    r = client.post("/api/billing/grant", json={"email": email, "planCode": plan}, headers=bearer(admin_token(client)))
    assert r.status_code == 200, r.text


def finish_job(client: TestClient, job_id: str) -> str:
    files = {"song": ("song.json", json.dumps(song_payload(source="audio")).encode(), "application/json")}
    r = client.post(f"/api/jobs/{job_id}/result", headers=bearer(admin_token(client)), files=files)
    assert r.status_code == 200, r.text
    return r.json()["songId"]


def fail_job(client: TestClient, job_id: str) -> None:
    with Session(client.app.state.engine) as s:
        job = s.get(Job, job_id)
        job.status = "failed"
        s.add(job)
        s.commit()


# --- Free ----------------------------------------------------------------------------


def test_free_chi_luyen_bai_co_san_nhung_van_nhap_duoc_midi(qclient):
    token = register(qclient)
    r = analyze(qclient, token)
    assert r.status_code == 402 and "Free" in r.json()["detail"]
    # Nhập MIDI/MusicXML không cần AI, không tốn lượt (đề xuất 1)
    assert qclient.post("/api/songs?rightsConfirmed=true", json=song_payload(), headers=bearer(token)).status_code == 201
    me = qclient.get("/api/billing/me", headers=bearer(token)).json()
    assert me["usage"]["uploadsRemaining"] == 0 and me["usage"]["uploadSources"] == []
    assert me["usage"]["chat"] == {"kind": "trial", "quota": 2, "used": 0, "remaining": 2}


# --- Premium: tổng theo kỳ, chỉ tính lượt thành công -------------------------------------


def test_premium_tinh_tong_theo_ky_va_job_hong_khong_tru_luot(qclient):
    token = register(qclient)
    grant(qclient, "user@example.com", "premium_1m")  # 2 lượt trong test
    first = analyze(qclient, token)
    assert first.status_code == 202
    assert analyze(qclient, token).status_code == 202
    assert analyze(qclient, token).status_code == 402
    # "Chỉ tính lượt tải được xử lý thành công; yêu cầu thất bại do lỗi kỹ thuật không bị trừ lượt."
    fail_job(qclient, first.json()["id"])
    assert analyze(qclient, token).status_code == 202
    with Session(qclient.app.state.engine) as s:
        jobs = s.exec(select(Job)).all()
        assert {j.period_id for j in jobs} != {None}


def test_gia_han_som_thi_ky_moi_noi_duoi_va_luot_khong_cong_don(qclient):
    token = register(qclient)
    grant(qclient, "user@example.com", "premium_1m")
    grant(qclient, "user@example.com", "premium_1m")
    me = qclient.get("/api/billing/me", headers=bearer(token)).json()
    periods = me["periods"]
    assert len(periods) == 2
    assert periods[1]["startsAt"] == periods[0]["endsAt"]  # không mất ngày nào
    # Kỳ sau chưa bắt đầu: lượt của nó chưa dùng được, chỉ có 2 lượt của kỳ hiện tại.
    assert me["usage"]["uploadsRemaining"] == 2
    assert me["entitlement"]["expiresAt"] == periods[1]["endsAt"]


def test_luot_chua_dung_mat_khi_het_ky(qclient):
    token = register(qclient)
    grant(qclient, "user@example.com", "premium_1m")
    with Session(qclient.app.state.engine) as s:
        p = s.exec(select(PlanPeriod)).one()
        p.starts_at = utcnow() - timedelta(days=40)
        p.ends_at = utcnow() - timedelta(days=1)
        s.add(p)
        s.commit()
    assert analyze(qclient, token).status_code == 402
    assert qclient.get("/api/billing/me", headers=bearer(token)).json()["entitlement"]["tier"] == "free"


# --- Pay-per-song -------------------------------------------------------------------


def test_pay_per_song_hai_bai_het_han_thi_khoa_nhung_khong_xoa(qclient):
    token = register(qclient)
    grant(qclient, "user@example.com", "song_pack_1m")
    jobs = [analyze(qclient, token) for _ in range(3)]
    assert [j.status_code for j in jobs] == [202, 202, 402]
    song_id = finish_job(qclient, jobs[0].json()["id"])
    with Session(qclient.app.state.engine) as s:
        rec = s.get(SongRecord, song_id)
        assert rec.pack_period_id is not None
    assert qclient.get(f"/api/songs/{song_id}", headers=bearer(token)).status_code == 200

    # Hết kỳ: khóa luyện tập, bài vẫn còn trong thư viện.
    with Session(qclient.app.state.engine) as s:
        p = s.exec(select(PlanPeriod)).one()
        p.ends_at = utcnow() - timedelta(minutes=1)
        s.add(p)
        s.commit()
    r = qclient.get(f"/api/songs/{song_id}", headers=bearer(token))
    assert r.status_code == 402 and "Pay-per-song" in r.json()["detail"]
    listed = {x["id"]: x for x in qclient.get("/api/songs?mine=true", headers=bearer(token)).json()}
    assert listed[song_id]["locked"] is True
    assert qclient.get(f"/api/songs/{song_id}/info", headers=bearer(token)).json()["locked"] is True
    assert qclient.get(f"/api/songs/{song_id}/export.musicxml?difficulty=easy", headers=bearer(token)).status_code == 402
    # Admin vẫn mở được (kiểm duyệt, hỗ trợ)
    assert qclient.get(f"/api/songs/{song_id}", headers=bearer(admin_token(qclient))).status_code == 200

    # Mua Premium thì mở lại.
    grant(qclient, "user@example.com", "premium_1m")
    assert qclient.get(f"/api/songs/{song_id}", headers=bearer(token)).status_code == 200
    listed = {x["id"]: x for x in qclient.get("/api/songs?mine=true", headers=bearer(token)).json()}
    assert listed[song_id]["locked"] is False


def test_pay_per_song_khong_cap_them_luot_hoi_dung_thu(qclient):
    token = register(qclient)
    grant(qclient, "user@example.com", "song_pack_1m")
    chat = qclient.get("/api/billing/me", headers=bearer(token)).json()["usage"]["chat"]
    assert chat["kind"] == "trial" and chat["quota"] == 2


def test_mua_hai_lan_pay_per_song_thi_duoc_bon_bai(qclient):
    token = register(qclient)
    grant(qclient, "user@example.com", "song_pack_1m")
    grant(qclient, "user@example.com", "song_pack_1m")
    assert [analyze(qclient, token).status_code for _ in range(5)] == [202, 202, 202, 202, 402]


# --- Education ------------------------------------------------------------------------


def _org_with(client, quota: int):
    admin = admin_token(client)
    org = make_org(client, admin)
    r = client.put(f"/api/orgs/{org['id']}", json={"uploadQuotaMonthly": quota}, headers=bearer(admin))
    assert r.status_code == 200, r.text
    assert r.json()["uploadQuotaMonthly"] == quota
    return admin, org


def test_trung_tam_dung_chung_luot_chi_giao_vien_tai(qclient):
    admin, org = _org_with(qclient, 1)
    gv1 = register(qclient, "gv1@example.com")
    gv2 = register(qclient, "gv2@example.com")
    hs = register(qclient, "hs@example.com")
    add_member(qclient, admin, org["id"], "gv1@example.com", "teacher")
    add_member(qclient, admin, org["id"], "gv2@example.com", "teacher")
    add_member(qclient, admin, org["id"], "hs@example.com", "student")

    assert analyze(qclient, gv1).status_code == 202
    r = analyze(qclient, gv2)  # dùng chung 1 lượt của trung tâm
    assert r.status_code == 402 and "Trung tâm" in r.json()["detail"]
    r = analyze(qclient, hs)
    assert r.status_code == 402 and "giáo viên" in r.json()["detail"]
    with Session(qclient.app.state.engine) as s:
        assert [j.org_id for j in s.exec(select(Job)).all()] == [org["id"]]


def test_giao_vien_co_premium_rieng_het_luot_trung_tam_thi_dung_luot_ca_nhan(qclient):
    admin, org = _org_with(qclient, 1)
    gv = register(qclient, "gv@example.com")
    add_member(qclient, admin, org["id"], "gv@example.com", "teacher")
    grant(qclient, "gv@example.com", "premium_1m")
    assert [analyze(qclient, gv).status_code for _ in range(4)] == [202, 202, 202, 402]
    with Session(qclient.app.state.engine) as s:
        jobs = s.exec(select(Job).order_by(Job.created_at)).all()
    assert jobs[0].org_id == org["id"] and jobs[0].period_id is None
    assert all(j.period_id is not None for j in jobs[1:])


def test_education_khong_co_tro_ly_tru_khi_co_premium_rieng(qclient, monkeypatch):
    admin, org = _org_with(qclient, 50)
    hs = register(qclient, "hs@example.com")
    add_member(qclient, admin, org["id"], "hs@example.com", "student")
    ent = billing.resolve_entitlement
    with Session(qclient.app.state.engine) as s:
        user = s.exec(select(User).where(User.email == "hs@example.com")).one()
        allow = billing.chat_allowance(s, user, qclient.app.state.settings, ent(s, user, qclient.app.state.settings))
        assert allow.kind == "education" and allow.remaining == 0
    # Đề xuất 9: thuộc trung tâm vẫn giữ Premium cá nhân
    grant(qclient, "hs@example.com", "premium_1m")
    me = qclient.get("/api/billing/me", headers=bearer(hs)).json()
    assert me["entitlement"]["tier"] == "premium" and me["entitlement"]["org"]["id"] == org["id"]
    assert me["usage"]["chat"]["kind"] == "premium"


# --- Trợ lý: dùng thử cả đời, Premium theo kỳ ---------------------------------------------


def test_luot_hoi_premium_khong_an_vao_luot_dung_thu(qclient):
    register(qclient)
    grant(qclient, "user@example.com", "premium_1m")
    with Session(qclient.app.state.engine) as s:
        user = s.exec(select(User).where(User.email == "user@example.com")).one()
        settings = qclient.app.state.settings
        allow = billing.chat_allowance(s, user, settings, billing.resolve_entitlement(s, user, settings))
        assert allow.kind == "premium" and allow.remaining == 2
        for _ in range(2):
            s.add(ChatMessage(session_id="phien-1234567", user_id=user.id, role="user", content="x", period_id=allow.period_id))
        s.commit()
        assert billing.chat_allowance(s, user, settings, billing.resolve_entitlement(s, user, settings)).remaining == 0
        # Hết kỳ Premium: quay về lượt dùng thử, còn nguyên 2 lượt.
        p = s.exec(select(PlanPeriod)).one()
        p.ends_at = utcnow() - timedelta(minutes=1)
        s.add(p)
        s.commit()
        allow = billing.chat_allowance(s, user, settings, billing.resolve_entitlement(s, user, settings))
        assert allow.kind == "trial" and allow.remaining == 2


def test_cau_hoi_truoc_ngay_ap_dung_khong_tinh_vao_dung_thu(qclient):
    register(qclient)
    settings = qclient.app.state.settings
    with Session(qclient.app.state.engine) as s:
        user = s.exec(select(User).where(User.email == "user@example.com")).one()
        old = settings.chat_trial_since - timedelta(days=3)
        s.add(ChatMessage(session_id="phien-1234567", user_id=user.id, role="user", content="cũ", created_at=old))
        s.commit()
        allow = billing.chat_allowance(s, user, settings, billing.resolve_entitlement(s, user, settings))
        assert allow.used == 0


# --- Email nhắc luyện tập ---------------------------------------------------------------


def test_nhac_luyen_tap_chi_gui_premium_bo_tap(qclient, mailbox):
    register(qclient, "bo-tap@example.com")
    register(qclient, "free@example.com")
    register(qclient, "tat-nhac@example.com")
    grant(qclient, "bo-tap@example.com", "premium_1m")
    grant(qclient, "tat-nhac@example.com", "premium_1m")
    engine = qclient.app.state.engine
    settings = qclient.app.state.settings
    now = utcnow() + timedelta(days=4)  # kỳ bắt đầu hôm nay, chưa tập buổi nào
    with Session(engine) as s:
        u = s.exec(select(User).where(User.email == "tat-nhac@example.com")).one()
        u.practice_reminders = False
        s.add(u)
        s.commit()
    before = len(mailbox.sent)
    assert reminders.send_due_reminders(engine, settings, qclient.app.state.email, now) == 1
    sent = mailbox.sent[before:]
    assert [m.to_email for m in sent] == ["bo-tap@example.com"]
    # Đã nhắc: không nhắc lại ngay, cũng không nhắc lại trước `repeat_days`.
    assert reminders.send_due_reminders(engine, settings, qclient.app.state.email, now + timedelta(days=1)) == 0
    assert reminders.send_due_reminders(engine, settings, qclient.app.state.email, now + timedelta(days=8)) == 1


def test_vua_tap_thi_khong_bi_nhac(qclient):
    register(qclient)
    grant(qclient, "user@example.com", "premium_1m")
    engine = qclient.app.state.engine
    now = utcnow() + timedelta(days=10)
    with Session(engine) as s:
        user = s.exec(select(User).where(User.email == "user@example.com")).one()
        song = SongRecord(id="bai-nhac", owner_id=user.id, title="x", source="midi", data={})
        s.add(song)
        s.commit()
        s.add(
            PracticeSession(
                user_id=user.id, song_id="bai-nhac", difficulty="easy", mode="play", tempo_factor=1.0, hand="both",
                input_source="keyboard", started_at=now, duration_sec=60, range_start=0, range_end=10, overall=80,
                note_accuracy=80, precision=80, f1=80, created_at=now - timedelta(days=1),
            )
        )
        s.commit()
        assert reminders.due_reminders(s, qclient.app.state.settings, now) == []


def test_tat_bat_nhac_luyen_tap(qclient):
    token = register(qclient)
    r = qclient.put("/api/billing/reminders", json={"enabled": False}, headers=bearer(token))
    assert r.status_code == 200 and r.json()["practiceReminders"] is False
    assert qclient.get("/api/billing/me", headers=bearer(token)).json()["practiceReminders"] is False

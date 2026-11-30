"""Dữ liệu tổng hợp có kết quả tính tay được."""

from datetime import datetime, timedelta

import pytest

from app.models import PracticeSession
from app.services.personalization import SongInfo, build_profile, build_recommendations
from tests.conftest import BASE_SONG, bearer, register, song_payload

NOW = datetime(2026, 9, 13, 12, 0, 0)


def ev(kind, eid=None, midi=None, start=None, hand=None, sf=None, df=None):
    return {
        "kind": kind, "expectedId": eid, "expectedMidi": midi, "expectedStart": start,
        "playedMidi": None, "playedTime": None, "offset": None, "hand": hand,
        "suggestedFinger": sf, "detectedFinger": df,
    }


def sess(song_id="s1", *, started_at=NOW, overall=70.0, tempo=0.8, difficulty="normal", mode="play",
         events=(), timing=None, range_start=0.0, range_end=8.0):
    return PracticeSession(
        user_id=1, song_id=song_id, difficulty=difficulty, mode=mode, tempo_factor=tempo, hand="both",
        input_source="midi", started_at=started_at, duration_sec=30.0, range_start=range_start,
        range_end=range_end, overall=overall, note_accuracy=0.0, precision=0.0, f1=0.0,
        timing=timing or {"count": 0, "meanOffset": 0, "meanAbsOffset": 0, "stdOffset": 0, "driftSlope": 0, "onTimeRatio": 0},
        note_events=list(events),
    )


def song_info(song_id="s1", title="Bài thử"):
    return SongInfo.from_song_data(song_id, title, BASE_SONG)


def events_session_a():
    r_midis = [60, 62, 64, 65, 67, 65, 64, 62]
    r_kinds = ["hit", "hit", "wrong", "missed", "hit", "hit", "hit", "hit"]
    out = []
    for i, (m, k) in enumerate(zip(r_midis, r_kinds)):
        sf = df = None
        if i == 0:
            sf, df = 1, 1
        if i == 1:
            sf, df = 2, 3
        out.append(ev(k, f"r{i}", m, i * 0.5, None if i == 7 else "right", sf, df))  # r7: tay lấy từ Song
    for i, (m, k) in enumerate(zip([48, 48, 43, 48], ["hit", "missed", "hit", "hit"])):
        out.append(ev(k, f"l{i}", m, float(i), "left"))
    out.append(ev("extra"))
    return out


def by_skill(items):
    return {d["skill"]: d for d in items}


def test_profile_values():
    a = sess(events=events_session_a(), overall=70.0,
             timing={"count": 9, "meanOffset": 0.03, "meanAbsOffset": 0.04, "stdOffset": 0.04, "driftSlope": 0.001, "onTimeRatio": 0.7})
    b = sess(started_at=NOW - timedelta(days=3), overall=85.0, tempo=0.7)
    prof = build_profile([a, b], {"s1": song_info()}, NOW)

    assert prof["sessionCount"] == 2
    assert prof["extraNotes"] == 1
    wb = 0.5 ** (3 / 14)
    assert prof["weightedOverall"] == pytest.approx((70 + 85 * wb) / (1 + wb), abs=0.01)

    hand = by_skill(prof["skills"]["hand"])
    assert (hand["right"]["attempts"], hand["right"]["correct"], hand["right"]["accuracy"]) == (8, 6, 0.75)
    assert hand["right"]["mastery"] == pytest.approx(0.7)
    assert (hand["left"]["attempts"], hand["left"]["correct"]) == (4, 3)
    assert hand["left"]["mastery"] == pytest.approx(4 / 6, abs=1e-4)

    pc = by_skill(prof["skills"]["pitchClass"])
    assert (pc["0"]["attempts"], pc["0"]["correct"]) == (4, 3)  # C: 60, 48, 48(missed), 48
    assert (pc["7"]["attempts"], pc["7"]["correct"]) == (2, 2)  # G: 67, 43
    assert (pc["4"]["attempts"], pc["4"]["correct"]) == (2, 1)  # E
    assert pc["0"]["label"] == "Đô (C)"

    rhythm = by_skill(prof["skills"]["rhythm"])
    assert (rhythm["le_one_beat"]["attempts"], rhythm["le_one_beat"]["correct"]) == (8, 6)
    assert (rhythm["le_two_beats"]["attempts"], rhythm["le_two_beats"]["correct"]) == (4, 3)

    interval = by_skill(prof["skills"]["interval"])
    assert (interval["step"]["attempts"], interval["step"]["correct"]) == (7, 5)
    assert (interval["same"]["attempts"], interval["same"]["correct"]) == (1, 0)
    assert (interval["fourth_fifth"]["attempts"], interval["fourth_fifth"]["correct"]) == (2, 2)

    assert prof["weakestSkills"][0]["skill"] == "step"
    assert prof["weakestSkills"][0]["mastery"] == pytest.approx(6 / 9, abs=1e-4)

    assert prof["timing"]["tendency"] == "late"
    assert prof["timing"]["steadiness"] == pytest.approx(0.04)
    assert prof["tempo"]["maxTempoFactor"] == 0.7
    assert prof["fingering"]["attempts"] == 2 and prof["fingering"]["correct"] == 1
    assert prof["fingering"]["byHand"]["right"]["accuracy"] == 0.5


def test_recommendations_weak_segment_slowdown_review():
    # ô 1 [0,2): 4 đúng; ô 2 [2,4): 3 lỗi/4; ô 3 [4,6): 2 lỗi/4; ô 4 [6,8): 4 đúng
    kinds = ["hit"] * 4 + ["wrong", "missed", "missed", "hit"] + ["missed", "hit", "wrong", "hit"] + ["hit"] * 4
    events = [ev(k, None, 60, i * 0.5) for i, k in enumerate(kinds)]
    last = sess(events=events, overall=30.0, tempo=0.8, started_at=NOW - timedelta(days=2))
    recs = build_recommendations([last], {"s1": song_info()}, NOW)
    kinds_out = [r["kind"] for r in recs]
    assert kinds_out == ["weak_segment", "tempo_down", "review"]

    weak = recs[0]
    assert (weak["rangeStart"], weak["rangeEnd"]) == (2.0, 6.0)
    assert weak["tempoFactor"] == 0.6 and weak["mode"] == "wait"
    assert weak["details"]["errors"] == 5 and weak["details"]["notes"] == 8
    assert weak["reason"] == (
        "Ô nhịp 2–3 bị sai hoặc thiếu 5/8 nốt (63%) trong 1 buổi tập gần nhất. "
        "Nên tập riêng đoạn này ở 60% tốc độ, chế độ chờ."
    )

    down = recs[1]
    assert down["tempoFactor"] == 0.7 and down["mode"] == "wait" and down["difficulty"] == "normal"
    assert down["reason"] == (
        "Buổi tập gần nhất đạt 30 điểm (dưới ngưỡng 60) ở 80% tốc độ, độ khó vừa → giảm xuống 70% tốc độ, chế độ chờ."
    )

    review = recs[2]
    assert review["details"]["streak"] == 0 and review["details"]["intervalDays"] == 1
    assert review["reason"].startswith("Đã 2 ngày kể từ buổi tập gần nhất (11/09/2026, 30 điểm).")


def test_recommendations_promotion_and_not_due():
    s1 = sess(overall=92.0, tempo=0.8, started_at=NOW - timedelta(days=2))
    s2 = sess(overall=95.0, tempo=0.8, started_at=NOW - timedelta(days=1))
    recs = build_recommendations([s1, s2], {"s1": song_info()}, NOW)
    assert [r["kind"] for r in recs] == ["tempo_up"]  # chuỗi 2 buổi tốt -> ôn sau 4 ngày, chưa đến hạn
    assert recs[0]["tempoFactor"] == 0.9
    assert "đạt 92, 95 điểm" in recs[0]["reason"]

    s3 = sess(overall=91.0, tempo=1.0, started_at=NOW - timedelta(hours=5))
    s4 = sess(overall=96.0, tempo=1.0, started_at=NOW - timedelta(hours=1))
    recs = build_recommendations([s3, s4], {"s1": song_info()}, NOW)
    assert recs[0]["kind"] == "difficulty_up"
    assert recs[0]["difficulty"] == "hard" and recs[0]["tempoFactor"] == 0.8


def test_sessions_api_and_profile(client):
    owner = register(client, "p1@example.com")
    other = register(client, "p2@example.com")
    sid = client.post("/api/songs?rightsConfirmed=true", json=song_payload(), headers=bearer(owner)).json()["id"]
    payload = {
        "songId": sid, "difficulty": "normal", "mode": "play", "tempoFactor": 0.8, "hand": "both",
        "inputSource": "midi", "startedAt": "2026-09-13T10:00:00+07:00", "durationSec": 42.5,
        "rangeStart": 0, "rangeEnd": 8,
        "result": {"overall": 70, "noteAccuracy": 0.75, "precision": 0.9, "f1": 0.82,
                   "timing": {"count": 9, "meanOffset": 0.03, "meanAbsOffset": 0.04, "stdOffset": 0.04,
                              "driftSlope": 0.001, "onTimeRatio": 0.7}},
        "noteEvents": events_session_a(),
    }
    r = client.post("/api/sessions", json=payload, headers=bearer(owner))
    assert r.status_code == 201, r.text
    assert r.json()["startedAt"] == "2026-09-13T03:00:00Z"
    assert r.json()["noteEventCount"] == 13

    # bài riêng tư của người khác -> 404
    assert client.post("/api/sessions", json=payload, headers=bearer(other)).status_code == 404
    bad = {**payload, "rangeStart": 5, "rangeEnd": 1}
    assert client.post("/api/sessions", json=bad, headers=bearer(owner)).status_code == 422

    rows = client.get("/api/sessions", params={"songId": sid, "includeEvents": True}, headers=bearer(owner)).json()
    assert len(rows) == 1 and len(rows[0]["noteEvents"]) == 13
    assert client.get("/api/sessions", headers=bearer(other)).json() == []

    prof = client.get("/api/me/profile", headers=bearer(owner)).json()
    assert prof["sessionCount"] == 1
    right = by_skill(prof["skills"]["hand"])["right"]
    assert (right["attempts"], right["correct"]) == (8, 6)

    recs = client.get("/api/me/recommendations", headers=bearer(owner))
    assert recs.status_code == 200
    assert all({"songId", "title", "rangeStart", "rangeEnd", "difficulty", "tempoFactor", "mode", "reason"} <= set(x) for x in recs.json())

    # Danh sách không kèm sự kiện: vẫn đếm đúng số sự kiện (bằng SQL) và có tên bài.
    light = client.get("/api/sessions", headers=bearer(owner)).json()
    assert len(light) == 1 and "noteEvents" not in light[0]
    assert light[0]["noteEventCount"] == 13
    assert light[0]["songTitle"] == song_payload()["meta"]["title"]

    # /me/summary = đúng hai endpoint cũ gộp lại (một lần đọc lịch sử).
    summ = client.get("/api/me/summary", headers=bearer(owner)).json()
    assert summ["profile"] == prof
    assert summ["recommendations"] == recs.json()


def test_buoi_che_do_cho_khong_lam_lech_diem_trung_binh(client):
    """Chế độ chờ luôn phải gõ đúng mới đi tiếp -> điểm không so sánh được với chế độ chấm điểm.

    Buổi chế độ chờ vẫn được lưu và đếm (để thống kê từng nốt), nhưng `weightedOverall` chỉ tính buổi "play".
    """
    from tests.conftest import bearer, register, song_payload

    owner = register(client, "hocvien@example.com")
    sid = client.post("/api/songs?rightsConfirmed=true", json=song_payload(), headers=bearer(owner)).json()["id"]

    def gui(mode: str, overall: float) -> None:
        payload = {
            "songId": sid,
            "difficulty": "easy",
            "mode": mode,
            "tempoFactor": 1.0,
            "hand": "both",
            "inputSource": "keyboard",
            "startedAt": "2026-09-16T03:00:00Z",
            "durationSec": 60.0,
            "rangeStart": 0.0,
            "rangeEnd": 8.0,
            "result": {
                "overall": overall,
                "noteAccuracy": overall / 100,
                "precision": 0.9,
                "f1": 0.9,
                "timing": {"count": 0, "meanOffset": 0.0, "meanAbsOffset": 0.0, "stdOffset": 0.0, "driftSlope": 0.0, "onTimeRatio": 0.0},
            },
            "noteEvents": [],
        }
        assert client.post("/api/sessions", json=payload, headers=bearer(owner)).status_code == 201

    gui("play", 60.0)
    gui("wait", 100.0)

    prof = client.get("/api/me/profile", headers=bearer(owner)).json()
    assert prof["sessionCount"] == 2
    assert prof["playSessionCount"] == 1 and prof["waitSessionCount"] == 1
    assert prof["weightedOverall"] == 60.0  # buổi chế độ chờ không kéo điểm lên
    assert prof["timing"]["sessions"] == 0  # cả hai buổi đều không có số liệu nhịp


def test_wait_session_missed_events_ignored():
    """Chế độ chờ: 'missed' không phải nốt bị sót (web cũ gửi mọi nốt là missed -> Tiến độ báo 0%, khách báo 19.09.26)."""
    old_wait = sess(mode="wait", overall=84.0, events=[ev("missed", f"r{i}", 60 + i, i * 0.5, "right") for i in range(8)])
    prof = build_profile([old_wait], {"s1": song_info()}, NOW)
    assert prof["skills"]["hand"] == [] or all(d["attempts"] == 0 for d in prof["skills"]["hand"])

    new_wait = sess(mode="wait", events=[ev("hit", "r0", 60, 0.0, "right"), ev("wrong", "r1", 62, 0.5, "right")])
    hand = by_skill(build_profile([new_wait], {"s1": song_info()}, NOW)["skills"]["hand"])
    assert (hand["right"]["attempts"], hand["right"]["correct"]) == (2, 1)

    # Chế độ chấm điểm vẫn tính 'missed'
    play = sess(mode="play", events=[ev("missed", "r0", 60, 0.0, "right")])
    hand = by_skill(build_profile([play], {"s1": song_info()}, NOW)["skills"]["hand"])
    assert (hand["right"]["attempts"], hand["right"]["correct"]) == (1, 0)

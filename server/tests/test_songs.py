import io

import pretty_midi
from music21 import converter
from sqlmodel import Session, select

from app.models import SongRecord, SongVersion
from tests.conftest import admin_token, bearer, register, song_payload


def _create(client, token, **query):
    r = client.post("/api/songs", json=song_payload(), headers=bearer(token), params={"rightsConfirmed": True, **query})
    assert r.status_code == 201, r.text
    return r.json()


def test_rearrange_rebuilds_arrangements_without_touching_source(client):
    payload = song_payload()
    payload["chords"] = [
        {"start": 0.0, "end": 2.0, "label": "C", "midi": []},
        {"start": 2.0, "end": 4.0, "label": "G", "midi": []},
    ]
    r = client.post("/api/songs/rearrange", json=payload)
    assert r.status_code == 200, r.text
    data = r.json()
    assert set(data["arrangements"]["piano"]) == {"easy", "normal", "hard"}
    assert all(data["arrangements"]["piano"][d]["notes"] for d in ("easy", "normal", "hard"))
    source_ids = [n["id"] for t in payload["tracks"] for n in t["notes"]]
    assert [n["id"] for t in data["tracks"] for n in t["notes"]] == source_ids
    assert [c["label"] for c in data["chords"]] == ["C", "G"]
    assert [g["label"] for g in data["arrangements"]["guitar"]] == ["C", "G"]
    # Không lưu gì lên server
    token = admin_token(client)
    assert client.get("/api/songs", headers=bearer(token)).json() == []


def test_rearrange_empty_song_is_422(client):
    payload = song_payload()
    payload["tracks"] = []
    r = client.post("/api/songs/rearrange", json=payload)
    assert r.status_code == 422, r.text


def test_crud_and_permissions(client):
    owner = register(client, "owner@example.com")
    other = register(client, "other@example.com")
    song = _create(client, owner)
    sid = song["id"]
    assert sid != "placeholder"

    # riêng tư: người khác và khách không thấy
    assert client.get(f"/api/songs/{sid}", headers=bearer(other)).status_code == 404
    assert client.get(f"/api/songs/{sid}").status_code == 404
    assert client.get("/api/songs").json() == []
    listed = client.get("/api/songs", headers=bearer(owner)).json()
    assert [s["id"] for s in listed] == [sid]
    assert listed[0]["owner"]["email"] == "owner@example.com"
    assert listed[0]["durationSec"] == 8.0 and listed[0]["bpm"] == 120.0 and listed[0]["key"] == "C"

    # admin thấy tất cả
    assert client.get(f"/api/songs/{sid}", headers=bearer(admin_token(client))).status_code == 200

    # PUT: lưu version cũ, set analysis.edited, đổi public
    edited = song_payload(title="Đã sửa")
    edited["id"] = "ignored-id"
    r = client.put(f"/api/songs/{sid}", json=edited, headers=bearer(owner), params={"isPublic": True})
    assert r.status_code == 200, r.text
    # Chủ bài chỉ ĐỀ NGHỊ công khai: khách chưa xem được cho tới khi admin duyệt
    assert client.get(f"/api/songs/{sid}").status_code == 404
    admin = admin_token(client)
    ra = client.post(f"/api/admin/songs/{sid}/moderate", json={"approve": True}, headers=bearer(admin))
    assert ra.status_code == 200, ra.text
    body = r.json()
    assert body["id"] == sid
    assert body["meta"]["title"] == "Đã sửa"
    assert body["analysis"]["edited"] is True
    with Session(client.app.state.engine) as s:
        versions = s.exec(select(SongVersion).where(SongVersion.song_id == sid)).all()
        assert len(versions) == 1
        assert versions[0].data["meta"]["title"] == "Bài thử"

    # public: ai cũng đọc được, nhưng không sửa được
    assert client.get(f"/api/songs/{sid}").status_code == 200
    assert client.get(f"/api/songs/{sid}", headers=bearer(other)).status_code == 200
    assert client.put(f"/api/songs/{sid}", json=edited, headers=bearer(other)).status_code == 403
    assert client.delete(f"/api/songs/{sid}", headers=bearer(other)).status_code == 403

    # schema sai -> 422
    bad = song_payload()
    bad["tracks"][0]["notes"][0]["midi"] = 200
    assert client.put(f"/api/songs/{sid}", json=bad, headers=bearer(owner)).status_code == 422

    assert client.delete(f"/api/songs/{sid}", headers=bearer(owner)).status_code == 204
    assert client.get(f"/api/songs/{sid}", headers=bearer(owner)).status_code == 404


def test_export_midi_and_musicxml(client):
    token = register(client)
    payload = song_payload()
    # thêm nốt chồng lấn + hợp âm để thử exporter
    payload["tracks"][0]["notes"].append(
        {"id": "x1", "midi": 72, "start": 0.25, "duration": 1.0, "velocity": 0.5, "hand": "right"}
    )
    r = client.post("/api/songs?rightsConfirmed=true", json=payload, headers=bearer(token))
    sid = r.json()["id"]

    r = client.get(f"/api/songs/{sid}/export.mid", headers=bearer(token))
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("audio/midi")
    pm = pretty_midi.PrettyMIDI(io.BytesIO(r.content))
    assert [i.name for i in pm.instruments] == ["Right Hand", "Left Hand"]
    assert sum(len(i.notes) for i in pm.instruments) == 13
    starts = sorted(round(n.start, 3) for n in pm.instruments[1].notes)
    assert starts == [0.0, 1.0, 2.0, 3.0]
    assert (pm.time_signature_changes[0].numerator, pm.time_signature_changes[0].denominator) == (4, 4)

    r = client.get(f"/api/songs/{sid}/export.musicxml", headers=bearer(token))
    assert r.status_code == 200, r.text
    score = converter.parseData(r.content.decode("utf-8"), format="musicxml")
    assert len(score.parts) == 2
    pitches = sorted(p.midi for n in score.parts[1].stripTies().flatten().notes for p in n.pitches)
    assert pitches == [43, 48, 48, 48]


def test_response_is_gzipped_for_large_bodies(client):
    """Song JSON nén lại còn khoảng 1/10 (khách báo 2026-09-20: trang Học bài đứng vì tải dữ liệu bài quá lâu)."""
    token = register(client, "gzip@example.com")
    song_id = _create(client, token)["id"]
    r = client.get(f"/api/songs/{song_id}", headers={**bearer(token), "Accept-Encoding": "gzip"})
    assert r.status_code == 200
    assert r.headers.get("content-encoding") == "gzip"
    assert r.json()["id"] == song_id  # giải nén ra vẫn đúng nội dung


def test_list_has_preview_and_my_best(client):
    """Thư viện (khách 2026-10-22): mỗi bài có ảnh xem trước (nốt đầu bài) và điểm cao nhất của người xem."""
    owner = register(client, "stars@example.com")
    sid = _create(client, owner)["id"]
    listed = client.get("/api/songs", headers=bearer(owner)).json()
    assert len(listed) == 1
    preview = listed[0]["preview"]
    # BASE_SONG: 8 nốt tay phải + 4 nốt tay trái, downbeat cách 2 giây -> 8 ô nhịp = 16 giây nhưng bài dài 8 giây
    assert preview["span"] == 8.0
    assert len(preview["notes"]) == 12
    assert preview["notes"][0] in ([0.0, 48, 1.0, 0], [0.0, 60, 0.5, 1])
    assert {n[3] for n in preview["notes"]} == {0, 1}
    assert listed[0]["myBest"] is None

    for overall in (40, 88, 70):
        payload = {
            "songId": sid, "difficulty": "normal", "mode": "play", "tempoFactor": 1.0, "hand": "both",
            "inputSource": "midi", "startedAt": "2026-10-22T10:00:00Z", "durationSec": 8, "rangeStart": 0, "rangeEnd": 8,
            "result": {"overall": overall, "noteAccuracy": 0.8, "precision": 0.8, "f1": 0.8,
                       "timing": {"count": 4, "meanOffset": 0, "meanAbsOffset": 0.02, "stdOffset": 0.02, "driftSlope": 0, "onTimeRatio": 0.9}},
            "noteEvents": [],
        }
        assert client.post("/api/sessions", json=payload, headers=bearer(owner)).status_code == 201
    listed = client.get("/api/songs", headers=bearer(owner)).json()
    assert listed[0]["myBest"] == {"overall": 88.0, "sessions": 3}
    # Người khác (admin) xem cùng bài: điểm là của riêng người xem
    assert client.get("/api/songs", headers=bearer(admin_token(client))).json()[0]["myBest"] is None

    # Bài lưu trước khi có cột preview (NULL) được tính bù khi liệt kê
    with Session(client.app.state.engine) as s:
        rec = s.get(SongRecord, sid)
        rec.preview = None
        s.add(rec)
        s.commit()
    assert client.get("/api/songs", headers=bearer(owner)).json()[0]["preview"]["span"] == 8.0

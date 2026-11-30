import json

from tests.conftest import admin_token, bearer, register, song_payload


def _analyze(client, token, name="song.mp3"):
    return client.post(
        "/api/songs/analyze",
        headers=bearer(token),
        files={"file": (name, b"ID3fake-audio-bytes", "audio/mpeg")},
        data={"title": "Bài audio", "artist": "Ca sĩ", "rightsConfirmed": "true"},
    )


def test_analyze_and_manual_result(client):
    user = register(client, "u@example.com")
    other = register(client, "o@example.com")
    r = _analyze(client, user)
    assert r.status_code == 202, r.text
    job = r.json()
    assert job["status"] == "queued" and job["dispatcher"] == "manual"
    assert job["inputDurationSec"] == 12.5
    jid = job["id"]

    assert client.get(f"/api/jobs/{jid}", headers=bearer(user)).status_code == 200
    assert client.get(f"/api/jobs/{jid}", headers=bearer(other)).status_code == 404
    assert [j["id"] for j in client.get("/api/jobs", headers=bearer(user)).json()] == [jid]

    files = {"song": ("song.json", json.dumps(song_payload(source="audio")).encode(), "application/json")}
    assert client.post(f"/api/jobs/{jid}/result", headers=bearer(user), files=files).status_code == 403

    admin = admin_token(client)
    bad = {"song": ("song.json", b'{"meta": {}}', "application/json")}
    assert client.post(f"/api/jobs/{jid}/result", headers=bearer(admin), files=bad).status_code == 422

    files["midi"] = ("song.mid", b"MThd-original-from-kaggle", "audio/midi")
    r = client.post(f"/api/jobs/{jid}/result", headers=bearer(admin), files=files)
    assert r.status_code == 200, r.text
    done = r.json()
    assert done["status"] == "succeeded" and done["songId"]

    sid = done["songId"]
    song = client.get(f"/api/songs/{sid}", headers=bearer(user)).json()
    assert song["id"] == sid and song["meta"]["source"] == "audio"
    # export dùng file gốc từ Kaggle
    assert client.get(f"/api/songs/{sid}/export.mid", headers=bearer(user)).content == b"MThd-original-from-kaggle"
    # upload lại khi đã xong -> 409
    assert client.post(f"/api/jobs/{jid}/result", headers=bearer(admin), files=files).status_code == 409


def test_analyze_rejects_long_audio_and_bad_extension(make_client):
    client = make_client(probe=lambda path: 10_000.0)
    user = register(client)
    r = _analyze(client, user)
    assert r.status_code == 422
    assert "vượt giới hạn" in r.json()["detail"]
    assert _analyze(client, user, name="song.txt").status_code == 415

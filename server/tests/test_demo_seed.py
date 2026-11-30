"""Bài demo phải nằm trong CSDL thì buổi tập với bài demo mới lưu được.

Lỗi trước đây: web có bài `demo-ode-to-joy` chỉ ở client, `POST /api/sessions` gọi `get_readable` nên
luôn trả 404 "Không tìm thấy bài hát" -> người dùng mới chơi bài duy nhất có sẵn thì tiến độ mãi trống.
"""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from app.main import create_app
from tests.conftest import bearer, register

DEMO = {
    "schemaVersion": 1,
    "id": "demo-bai-mau",
    "meta": {
        "title": "Bài mẫu",
        "artist": None,
        "source": "demo",
        "durationSec": 4.0,
        "bpm": 120.0,
        "timeSignature": [4, 4],
        "key": "C",
    },
    "beats": [0.0, 0.5, 1.0, 1.5, 2.0],
    "downbeats": [0.0, 2.0],
    "tracks": [
        {
            "id": "rh",
            "name": "Right Hand",
            "role": "melody",
            "notes": [
                {"id": "r0", "midi": 60, "start": 0.0, "duration": 0.5, "velocity": 0.8, "hand": "right"},
                {"id": "r1", "midi": 62, "start": 0.5, "duration": 0.5, "velocity": 0.8, "hand": "right"},
            ],
        }
    ],
    "chords": [],
    "arrangements": {"piano": {}, "guitar": []},
    "analysis": None,
}


def _client(settings, tmp_path, songs=(DEMO,)) -> TestClient:
    path = tmp_path / "demo-songs.json"
    path.write_text(json.dumps(list(songs)), encoding="utf-8")
    app = create_app(settings.model_copy(update={"seed_demo_songs": True, "demo_songs_file": path}))
    client = TestClient(app)
    client.__enter__()
    return client


def test_nap_bai_demo_va_luu_duoc_buoi_tap(settings, tmp_path):
    client = _client(settings, tmp_path)
    try:
        khach = client.get("/api/songs").json()
        assert [s["id"] for s in khach] == ["demo-bai-mau"]  # công khai, khách xem được
        assert khach[0]["canEdit"] is False

        token = register(client)
        r = client.post(
            "/api/sessions",
            headers=bearer(token),
            json={
                "songId": "demo-bai-mau",
                "difficulty": "easy",
                "mode": "play",
                "tempoFactor": 1.0,
                "hand": "both",
                "inputSource": "midi",
                "startedAt": "2026-09-16T10:00:00Z",
                "durationSec": 30.0,
                "rangeStart": 0.0,
                "rangeEnd": 4.0,
                "result": {
                    "overall": 80.0,
                    "noteAccuracy": 0.8,
                    "precision": 0.9,
                    "f1": 0.85,
                    "timing": {
                        "count": 2,
                        "meanOffset": 0.01,
                        "meanAbsOffset": 0.02,
                        "stdOffset": 0.01,
                        "driftSlope": 0.0,
                        "onTimeRatio": 0.9,
                    },
                },
                "noteEvents": [],
            },
        )
        assert r.status_code == 201, r.text
        assert client.get("/api/me/profile", headers=bearer(token)).json()["sessionCount"] == 1
    finally:
        client.__exit__(None, None, None)


def test_nap_lai_khi_bai_demo_doi_noi_dung(settings, tmp_path):
    client = _client(settings, tmp_path)
    client.__exit__(None, None, None)

    doi = json.loads(json.dumps(DEMO))
    doi["meta"]["title"] = "Bài mẫu đã sửa"
    client2 = _client(settings, tmp_path, songs=(doi,))
    try:
        song = client2.get("/api/songs/demo-bai-mau").json()
        assert song["meta"]["title"] == "Bài mẫu đã sửa"
        assert len(client2.get("/api/songs").json()) == 1  # cập nhật tại chỗ, không tạo bài trùng
    finally:
        client2.__exit__(None, None, None)


def test_file_demo_thuc_te_khop_schema(settings, tmp_path):
    """File `server/seed/demo-songs.json` do `npm run export-demo` sinh ra phải nạp được."""
    client = TestClient(create_app(settings.model_copy(update={"seed_demo_songs": True})))
    client.__enter__()
    try:
        ids = [s["id"] for s in client.get("/api/songs").json()]
        assert "demo-ode-to-joy" in ids
    finally:
        client.__exit__(None, None, None)

"""Tiến độ Học cơ bản (khách 2026-11-22: học xong bài 1 mới mở bài 2)."""

from __future__ import annotations

from tests.conftest import bearer, register


def test_chua_dang_nhap_thi_401(client):
    assert client.get("/api/lessons/progress").status_code == 401
    assert client.post("/api/lessons/progress", json={"lessonId": "ten-not"}).status_code == 401


def test_luu_va_doc_tien_do_theo_tai_khoan(client):
    t1 = register(client, "a@example.com")
    t2 = register(client, "b@example.com")
    r = client.post("/api/lessons/progress", json={"lessonId": "ten-not", "score": 66.7}, headers=bearer(t1))
    assert r.status_code == 200, r.text
    assert r.json()["lessonId"] == "ten-not" and r.json()["attempts"] == 1 and r.json()["bestScore"] == 66.7
    client.post("/api/lessons/progress", json={"lessonId": "so-ngon"}, headers=bearer(t1))
    mine = client.get("/api/lessons/progress", headers=bearer(t1)).json()["items"]
    assert [i["lessonId"] for i in mine] == ["ten-not", "so-ngon"]
    assert mine[1]["bestScore"] is None and mine[0]["completedAt"].endswith("Z")
    # Tài khoản khác không thấy gì
    assert client.get("/api/lessons/progress", headers=bearer(t2)).json()["items"] == []


def test_hoan_thanh_lai_thi_dem_so_lan_va_giu_diem_cao_nhat(client):
    t = register(client)
    client.post("/api/lessons/progress", json={"lessonId": "ten-not", "score": 60}, headers=bearer(t))
    r = client.post("/api/lessons/progress", json={"lessonId": "ten-not", "score": 40}, headers=bearer(t))
    assert r.json()["attempts"] == 2 and r.json()["bestScore"] == 60
    r = client.post("/api/lessons/progress", json={"lessonId": "ten-not", "score": 90}, headers=bearer(t))
    assert r.json()["attempts"] == 3 and r.json()["bestScore"] == 90
    assert len(client.get("/api/lessons/progress", headers=bearer(t)).json()["items"]) == 1


def test_ma_bai_la_va_qua_nhieu_bai_bi_tu_choi(client):
    t = register(client)
    assert client.post("/api/lessons/progress", json={"lessonId": "Bài 1"}, headers=bearer(t)).status_code == 422
    assert client.post("/api/lessons/progress", json={"lessonId": "x" * 65}, headers=bearer(t)).status_code == 422
    assert client.post("/api/lessons/progress", json={"lessonId": "ok", "score": 101}, headers=bearer(t)).status_code == 422
    for i in range(100):
        assert client.post("/api/lessons/progress", json={"lessonId": f"bai-{i}"}, headers=bearer(t)).status_code == 200
    assert client.post("/api/lessons/progress", json={"lessonId": "bai-thu-101"}, headers=bearer(t)).status_code == 422

"""Ảnh bìa bài hát và phân trang thư viện (2026-10-25)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import admin_token, bearer, register, song_payload

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


def _song(client: TestClient, token: str, title: str = "Bai thu") -> str:
    r = client.post("/api/songs?rightsConfirmed=true", json=song_payload(title=title), headers=bearer(token))
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _put(client: TestClient, sid: str, token: str, data: bytes, name: str = "a.png"):
    return client.put(f"/api/songs/{sid}/cover", files={"file": (name, data, "image/png")}, headers=bearer(token))


def test_chu_bai_dat_xem_va_bo_anh_bia(client: TestClient):
    tok = register(client, "chu@example.com")
    sid = _song(client, tok)
    r = _put(client, sid, tok, PNG)
    assert r.status_code == 200, r.text
    url = r.json()["coverUrl"]
    assert url.startswith(f"/api/songs/{sid}/cover?v=")
    # danh sách trả coverUrl
    lst = client.get("/api/songs", headers=bearer(tok)).json()
    assert next(s for s in lst if s["id"] == sid)["coverUrl"] == url
    # xem ảnh: bài riêng tư cần token
    assert client.get(url).status_code == 404
    got = client.get(url, headers=bearer(tok))
    assert got.status_code == 200 and got.content == PNG and got.headers["content-type"] == "image/png"
    # đổi ảnh: URL đổi theo
    url2 = _put(client, sid, tok, JPEG, "b.jpg").json()["coverUrl"]
    assert url2 != url
    assert client.get(url2, headers=bearer(tok)).headers["content-type"] == "image/jpeg"
    # bỏ ảnh
    assert client.delete(f"/api/songs/{sid}/cover", headers=bearer(tok)).status_code == 204
    assert client.get(url2, headers=bearer(tok)).status_code == 404
    assert next(s for s in client.get("/api/songs", headers=bearer(tok)).json() if s["id"] == sid)["coverUrl"] is None


def test_chi_nhan_anh_that_va_gioi_han_dung_luong(client: TestClient):
    tok = register(client, "chu2@example.com")
    sid = _song(client, tok)
    assert _put(client, sid, tok, b"GIF89a" + b"\x00" * 20, "x.png").status_code == 415
    assert _put(client, sid, tok, b"<svg></svg>", "x.png").status_code == 415
    big = PNG + b"\x00" * (2 * 1024 * 1024)
    assert _put(client, sid, tok, big).status_code == 413


def test_nguoi_khac_khong_sua_duoc_anh_bia(client: TestClient):
    chu = register(client, "chu3@example.com")
    la = register(client, "la3@example.com")
    sid = _song(client, chu)
    assert _put(client, sid, la, PNG).status_code in (403, 404)
    assert client.delete(f"/api/songs/{sid}/cover", headers=bearer(la)).status_code in (403, 404)


def test_admin_doi_anh_bai_cong_khai_khong_phai_cho_duyet(client: TestClient):
    """User 2026-10-25: admin thì duyệt thẳng, không chờ."""
    admin = admin_token(client)
    sid = _song(client, admin, "Bai cong khai")
    assert client.put(f"/api/songs/{sid}?isPublic=true", json=client.get(f"/api/songs/{sid}", headers=bearer(admin)).json(), headers=bearer(admin)).status_code == 200
    r = _put(client, sid, admin, PNG)
    assert r.status_code == 200 and r.json()["publishState"] == "public"
    # bài công khai: khách xem được ảnh, cache công khai
    got = client.get(r.json()["coverUrl"])
    assert got.status_code == 200 and got.headers["cache-control"].startswith("public")


def test_chu_bai_doi_anh_bai_dang_cong_khai_thi_ve_cho_duyet(client: TestClient):
    admin = admin_token(client)
    tok = register(client, "chu4@example.com")
    sid = _song(client, tok, "Bai cua chu")
    client.put(f"/api/songs/{sid}?isPublic=true", json=client.get(f"/api/songs/{sid}", headers=bearer(tok)).json(), headers=bearer(tok))
    assert client.post(f"/api/admin/songs/{sid}/moderate", json={"approve": True}, headers=bearer(admin)).status_code == 200
    r = _put(client, sid, tok, PNG)
    assert r.json()["publishState"] == "pending"


def test_tong_so_bai_trong_header_cho_phan_trang(client: TestClient):
    tok = register(client, "nhieubai@example.com")
    for i in range(5):
        _song(client, tok, f"Bai {i}")
    r = client.get("/api/songs?mine=true&limit=2&offset=0", headers=bearer(tok))
    assert len(r.json()) == 2 and r.headers["x-total-count"] == "5"
    r = client.get("/api/songs?mine=true&limit=2&offset=4", headers=bearer(tok))
    assert len(r.json()) == 1 and r.headers["x-total-count"] == "5"

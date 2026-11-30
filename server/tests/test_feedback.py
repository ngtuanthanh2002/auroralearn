"""Đánh giá trải nghiệm sau khi chơi xong bài (khách yêu cầu 2026-10-05)."""

from __future__ import annotations

import csv
import io

from sqlmodel import Session, select

from app.models import Feedback
from tests.conftest import admin_token, bearer, register, song_payload


def _song(client, token, **params) -> str:
    r = client.post("/api/songs", json=song_payload(), headers=bearer(token), params={"rightsConfirmed": True, **params})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _rows(client) -> list[Feedback]:
    with Session(client.app.state.engine) as s:
        return list(s.exec(select(Feedback).order_by(Feedback.id)).all())


def test_nguoi_dung_gui_danh_gia_gan_dung_bai(client):
    token = register(client)
    sid = _song(client, token)
    r = client.post(
        "/api/feedback",
        json={"rating": 5, "tags": ["easy", "easy", "sound_good"], "comment": "  Rất dễ dùng  ", "allowQuote": True,
              "songId": sid, "sessionId": "abc", "mode": "play", "instrument": "piano", "inputSource": "keyboard",
              "score": 87.5},
        headers=bearer(token),
    )
    assert r.status_code == 201, r.text
    (fb,) = _rows(client)
    assert fb.user_id is not None and fb.rating == 5
    assert fb.tags == ["easy", "sound_good"]  # bỏ trùng
    assert fb.comment == "Rất dễ dùng" and fb.allow_quote is True
    assert fb.song_id == sid and fb.song_title == song_payload()["meta"]["title"]
    assert fb.score == 87.5 and fb.mode == "play"


def test_khach_chua_dang_nhap_gui_duoc(client):
    r = client.post("/api/feedback", json={"rating": 4})
    assert r.status_code == 201, r.text
    (fb,) = _rows(client)
    assert fb.user_id is None and fb.ip


def test_khong_lo_ten_bai_rieng_tu_cua_nguoi_khac(client):
    owner = register(client, "owner@example.com")
    sid = _song(client, owner)  # riêng tư
    r = client.post("/api/feedback", json={"rating": 3, "songId": sid})
    assert r.status_code == 201
    (fb,) = _rows(client)
    assert fb.song_id is None and fb.song_title is None


def test_khong_co_nhan_xet_thi_khong_danh_dau_trich_dan(client):
    client.post("/api/feedback", json={"rating": 5, "allowQuote": True, "comment": "   "})
    (fb,) = _rows(client)
    assert fb.comment is None and fb.allow_quote is False


def test_kiem_tra_dau_vao(client):
    assert client.post("/api/feedback", json={"rating": 0}).status_code == 422
    assert client.post("/api/feedback", json={"rating": 6}).status_code == 422
    assert client.post("/api/feedback", json={"rating": 5, "tags": ["khong-co"]}).status_code == 422
    assert client.post("/api/feedback", json={"rating": 5, "comment": "x" * 1001}).status_code == 422
    assert client.post("/api/feedback", json={"rating": 5, "score": 150}).status_code == 422
    assert _rows(client) == []


def test_chan_gui_hang_loat_theo_ip(make_client, settings):
    settings.feedback_max_per_ip = 2
    client = make_client()
    assert client.post("/api/feedback", json={"rating": 5}).status_code == 201
    assert client.post("/api/feedback", json={"rating": 5}).status_code == 201
    r = client.post("/api/feedback", json={"rating": 5})
    assert r.status_code == 429 and "Retry-After" in r.headers
    assert len(_rows(client)) == 2


def test_admin_xem_tong_hop_loc_va_phan_trang(client):
    user = register(client)
    for rating, tags, comment, quote in [
        (5, ["easy"], "Hay", True),
        (4, ["easy", "sound_good"], None, False),
        (2, ["scoring_wrong"], "Chấm sai nốt", False),
    ]:
        assert client.post("/api/feedback", json={"rating": rating, "tags": tags, "comment": comment, "allowQuote": quote},
                           headers=bearer(user)).status_code == 201
    admin = bearer(admin_token(client))

    assert client.get("/api/admin/feedback", headers=bearer(user)).status_code == 403
    body = client.get("/api/admin/feedback", headers=admin).json()
    summary = body["summary"]
    assert summary["count"] == 3 and summary["average"] == 3.67
    assert summary["distribution"] == {"1": 0, "2": 1, "3": 0, "4": 1, "5": 1}
    assert summary["tags"] == {"easy": 2, "sound_good": 1, "scoring_wrong": 1}
    assert summary["quotable"] == 1 and summary["recent7d"] == 3
    assert body["total"] == 3 and [i["rating"] for i in body["items"]] == [2, 4, 5]  # mới nhất trước
    assert body["items"][0]["email"] == "user@example.com"

    low = client.get("/api/admin/feedback", params={"rating": 2}, headers=admin).json()
    assert low["total"] == 1 and low["summary"]["count"] == 3  # tổng hợp không theo bộ lọc
    quotes = client.get("/api/admin/feedback", params={"quotable": True}, headers=admin).json()
    assert [i["comment"] for i in quotes["items"]] == ["Hay"]
    page = client.get("/api/admin/feedback", params={"limit": 1, "offset": 1}, headers=admin).json()
    assert page["total"] == 3 and [i["rating"] for i in page["items"]] == [4]


def test_admin_xuat_csv_khong_co_email_va_chong_cong_thuc(client):
    client.post("/api/feedback", json={"rating": 1, "comment": "=HYPERLINK(\"http://x\")"})
    client.post("/api/feedback", json={"rating": 5, "comment": "Tuyệt vời", "allowQuote": True})
    admin = bearer(admin_token(client))
    r = client.get("/api/admin/feedback.csv", headers=admin)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert r.content.startswith("﻿".encode("utf-8"))  # BOM cho Excel
    rows = list(csv.reader(io.StringIO(r.content.decode("utf-8-sig"))))
    assert rows[0][1] == "Số sao" and len(rows) == 3
    comments = {row[3] for row in rows[1:]}
    assert comments == {"Tuyệt vời", "'=HYPERLINK(\"http://x\")"}
    assert "@" not in r.content.decode("utf-8-sig")
    only_quotes = client.get("/api/admin/feedback.csv", params={"quotable": True}, headers=admin)
    assert len(list(csv.reader(io.StringIO(only_quotes.content.decode("utf-8-sig"))))) == 2
    assert client.get("/api/admin/feedback.csv").status_code == 401

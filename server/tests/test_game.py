"""Mini game mũi tên: chart Happy Birthday, chấm điểm tất định, bắt đăng nhập, 1 lượt, xếp hạng theo điểm rồi độ lệch."""

from __future__ import annotations

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.models import GameScore, User, utcnow
from app.routers import game as game_router
from app.services import game
from app.services.game import ChartNote, Tap
from app.song_schema import Song
from tests.conftest import admin_token, bearer, register

# --- Chart ---


def test_giai_dieu_du_25_not_25_phach():
    assert len(game.MELODY) == 25
    assert sum(b for _, b in game.MELODY) == game.ROUND_BEATS


def test_15_giay_dau_de_roi_nhanh_dan():
    first = [n for n in game.CHART if n.t < 15.0]
    rest = [n for n in game.CHART if n.t >= 15.0]
    assert game.EASY_SEC == 15.0
    assert first and rest
    # Vòng đầu: cách nhau ít nhất một phách 100 BPM (0,6 giây), tốc độ rơi không đổi.
    gaps_first = [b.t - a.t for a, b in zip(first, first[1:])]
    assert min(gaps_first) == pytest.approx(0.6, abs=0.002)
    assert {n.approach for n in first} == {game.START_APPROACH_SEC}
    # Sau đó khoảng cách một phách ngắn dần tới gấp đôi tốc độ (0,3 giây), mũi tên rơi nhanh dần.
    gaps_rest = [b.t - a.t for a, b in zip(rest, rest[1:])]
    assert min(gaps_rest) == pytest.approx(0.3, abs=0.02)
    assert min(gaps_rest) > 0.25  # nốt láy không có mũi tên nên không có cú bấm dồn quá sát
    approaches = [n.approach for n in rest]
    assert approaches == sorted(approaches, reverse=True) and approaches[-1] < 1.05
    # Nhịp thực sự tăng dần: thời lượng từng vòng ngắn đi
    rounds = [game.beat_time(game.ROUND_BEATS * (i + 1)) - game.beat_time(game.ROUND_BEATS * i) for i in range(game.ROUNDS)]
    assert rounds == sorted(rounds, reverse=True) and rounds[0] == pytest.approx(15.0)
    assert game.DURATION_SEC == pytest.approx(15 + 45 * 0.693147, abs=0.01)


def test_chart_hai_mui_ten_lien_tiep_khac_lan_du_4_lan_tang_dan():
    assert len(game.CHART) == 84  # 21 mũi tên mỗi vòng x 4 vòng
    assert all(a.lane != b.lane for a, b in zip(game.CHART, game.CHART[1:]))
    assert {n.lane for n in game.CHART} == {0, 1, 2, 3}
    times = [n.t for n in game.CHART]
    assert times == sorted(times)


def test_am_thanh_co_giai_dieu_day_du_va_song_hop_le():
    melody = [n for n in game.SOUND if n["velocity"] == 0.85]
    assert len(melody) == 25 * game.ROUNDS  # nốt không có mũi tên vẫn kêu
    assert all(n["duration"] > 0 for n in game.SOUND)
    Song.model_validate(game.build_song_data())


# --- Chấm điểm ---

CHART = [ChartNote(0.0, 0), ChartNote(0.5, 1), ChartNote(1.0, 2), ChartNote(1.5, 3)]


def test_cham_diem_perfect_good_miss_va_combo():
    taps = [Tap(0.01, 0), Tap(0.6, 1), Tap(1.3, 2)]  # perfect, good (lệch 0,1), trượt cửa sổ (lệch 0,3) = thừa; nốt 3 và 4 trượt
    r = game.score_taps(CHART, taps)
    assert (r.perfect, r.good, r.miss, r.extra) == (1, 1, 2, 1)
    # 100 x 1.00 + 60 x 1.02 = 161.2, rồi trừ 20 vì bấm thừa -> 141
    assert r.score == 141
    assert r.max_combo == 2
    assert abs(r.accuracy - (1 + 0.6) / 4) < 1e-9


def test_cham_diem_toan_perfect_bang_max_score_va_sai_lan_khong_tinh():
    taps = [Tap(n.t, n.lane) for n in CHART]
    r = game.score_taps(CHART, taps)
    assert r.score == game.max_score(4) == 100 + 102 + 104 + 106
    assert r.max_combo == 4 and r.miss == 0
    wrong_lane = [Tap(n.t, (n.lane + 1) % 4) for n in CHART]
    r2 = game.score_taps(CHART, wrong_lane)
    assert r2.perfect == 0 and r2.miss == 4 and r2.extra == 4 and r2.score == 0


def test_do_lech_trung_binh_chi_tinh_mui_ten_trung():
    r = game.score_taps(CHART, [Tap(0.01, 0), Tap(0.47, 1), Tap(9.0, 2)])  # lệch 10 ms, 30 ms, một lần bấm thừa không tính
    assert r.mean_error_ms == pytest.approx(20.0, abs=0.001)
    assert game.score_taps(CHART, []).mean_error_ms is None


def test_kiem_tra_danh_sach_bam():
    assert game.validate_taps(CHART, [Tap(0.0, 0), Tap(0.01, 0)], 2.0) == "Hai lần bấm cùng làn quá sát nhau"
    assert game.validate_taps(CHART, [Tap(1.0, 0), Tap(0.5, 1)], 2.0) == "Danh sách lần bấm không theo thứ tự thời gian"
    assert game.validate_taps(CHART, [Tap(9.0, 0)], 2.0) == "Lần bấm nằm ngoài thời gian bài"
    assert game.validate_taps(CHART, [Tap(0.1 * i, i % 4) for i in range(70)], 10.0) == "Số lần bấm nhiều bất thường"
    assert game.validate_taps(CHART, [Tap(0.0, 0), Tap(0.5, 1)], 2.0) is None


# --- API ---

ALL_TAPS = [{"lane": n.lane, "t": n.t} for n in game.CHART]
FIRST_HALF = ALL_TAPS[:42]


@pytest.fixture
def after_song(monkeypatch):
    """Cho đồng hồ máy chủ chạy qua hết bài (không phải chờ 46 giây thật)."""
    monkeypatch.setattr(game_router, "utcnow", lambda: utcnow() + timedelta(seconds=120))


def player(client: TestClient, email: str, nickname: str) -> dict:
    headers = bearer(register(client, email))
    assert client.put("/api/game/nickname", json={"nickname": nickname}, headers=headers).status_code == 200
    return headers


def start(client: TestClient, headers: dict) -> int:
    r = client.post("/api/game/attempts", headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["attemptId"]


def test_moi_endpoint_deu_bat_dang_nhap(client: TestClient):
    assert client.get("/api/game/state").status_code == 401
    assert client.post("/api/game/attempts").status_code == 401
    assert client.post("/api/game/scores", json={"attemptId": 1, "taps": []}).status_code == 401
    assert client.put("/api/game/nickname", json={"nickname": "Abc"}).status_code == 401
    # Đường cũ cho khách vãng lai không còn
    assert client.get("/api/game/songs").status_code == 404
    assert client.get(f"/api/game/chart/{game.GAME_SONG_ID}").status_code == 404
    assert client.get(f"/api/game/leaderboard/{game.GAME_SONG_ID}").status_code == 404


def test_state_tra_chart_luot_va_bang(client: TestClient):
    headers = player(client, "a@example.com", "Aa")
    body = client.get("/api/game/state", headers=headers).json()
    assert body["chart"]["count"] == 84 and body["chart"]["title"] == "Happy Birthday" and body["chart"]["easySec"] == 15.0
    assert body["chart"]["maxScore"] == game.max_score(84) and body["chart"]["notes"][0] == {"t": 0.0, "lane": 0, "approachSec": 1.6}
    assert body["attempts"] == {"max": 1, "used": 0, "remaining": 1, "items": []}
    assert body["leaderboard"] == {"rows": [], "players": 0, "me": None}


def test_phai_dat_biet_danh_truoc_khi_choi_va_khong_mat_luot(client: TestClient):
    headers = bearer(register(client, "n@example.com"))
    assert client.post("/api/game/attempts", headers=headers).status_code == 409
    assert client.get("/api/game/state", headers=headers).json()["attempts"]["used"] == 0


def test_moi_tai_khoan_mot_luot_luot_hai_bi_chan(client: TestClient, after_song):
    headers = player(client, "a@example.com", "Tiên Phan")
    body = client.post("/api/game/scores", json={"attemptId": start(client, headers), "taps": ALL_TAPS}, headers=headers).json()
    assert body["score"] == game.max_score(84) == 14250
    assert body["rank"] == 1 and body["players"] == 1 and body["attempts"]["remaining"] == 0
    assert [(r["nickname"], r["score"]) for r in body["leaderboard"]["rows"]] == [("Tiên Phan", body["score"])]
    assert "example.com" not in str(body["leaderboard"])
    second = client.post("/api/game/attempts", headers=headers)
    assert second.status_code == 403 and "hết lượt" in second.json()["detail"]


def test_thoat_giua_chung_van_mat_luot(client: TestClient):
    headers = player(client, "a@example.com", "Aa")
    start(client, headers)
    state = client.get("/api/game/state", headers=headers).json()["attempts"]
    assert state["used"] == 1 and state["remaining"] == 0 and state["items"] == [{"no": 1, "score": None}]
    assert client.post("/api/game/attempts", headers=headers).status_code == 403


def taps_lech(offset: float) -> list[dict]:
    return [{"lane": n.lane, "t": round(n.t + offset, 3)} for n in game.CHART]


def play(client: TestClient, email: str, nickname: str, offset: float) -> dict:
    headers = player(client, email, nickname)
    r = client.post("/api/game/scores", json={"attemptId": start(client, headers), "taps": taps_lech(offset)}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def test_cung_diem_toi_da_ai_it_lech_hon_xep_tren(client: TestClient, after_song):
    a = play(client, "a@example.com", "Lech30", 0.03)
    b = play(client, "b@example.com", "Lech10", -0.01)
    c = play(client, "c@example.com", "Lech20", 0.02)
    assert a["score"] == b["score"] == c["score"] == 14250
    assert a["meanErrorMs"] == pytest.approx(30, abs=0.01) and b["meanErrorMs"] == pytest.approx(10, abs=0.01)
    assert b["rank"] == 1 and c["rank"] == 2
    assert [(r["rank"], r["nickname"]) for r in c["leaderboard"]["rows"]] == [(1, "Lech10"), (2, "Lech20"), (3, "Lech30")]
    assert c["leaderboard"]["me"] == {"rank": 2, "score": 14250}


def test_cung_diem_cung_do_lech_ai_xong_truoc_xep_tren(client: TestClient, after_song):
    play(client, "a@example.com", "Truoc", 0.01)
    b = play(client, "b@example.com", "Sau", 0.01)
    assert b["rank"] == 2 and [r["nickname"] for r in b["leaderboard"]["rows"]] == ["Truoc", "Sau"]


def test_diem_cao_hon_luon_dung_truoc_do_lech(client: TestClient, after_song):
    # Lệch 100 ms: toàn "Tốt", điểm thấp hơn dù đến trước
    low = play(client, "a@example.com", "Thap", 0.1)
    high = play(client, "b@example.com", "Cao", 0.05)
    assert low["score"] < high["score"] and high["rank"] == 1


def test_tai_khoan_thoi_hai_luot_chi_mot_dong_diem_cu_chua_co_do_lech_xep_sau(client: TestClient, after_song):
    old = player(client, "old@example.com", "Cu")
    with Session(client.app.state.engine) as db:
        uid = db.exec(select(User.id).where(User.email == "old@example.com")).one()
        for score in (9000, 14250):
            db.add(GameScore(user_id=uid, song_id=game.GAME_SONG_ID, difficulty=game.GAME_LEVEL, score=score, max_combo=84, perfect=84, good=0, miss=0, accuracy=1.0))
        db.commit()
    new = play(client, "new@example.com", "Moi", 0.04)
    assert [(r["nickname"], r["score"]) for r in new["leaderboard"]["rows"]] == [("Moi", 14250), ("Cu", 14250)]
    assert new["leaderboard"]["rows"][1]["meanErrorMs"] is None
    assert client.get("/api/game/state", headers=old).json()["leaderboard"]["me"] == {"rank": 2, "score": 14250}


def test_gui_lai_cung_luot_khong_ghi_them_khong_doi_diem(client: TestClient, after_song):
    headers = player(client, "a@example.com", "Aa")
    attempt = start(client, headers)
    a = client.post("/api/game/scores", json={"attemptId": attempt, "taps": FIRST_HALF}, headers=headers).json()
    # Đổi danh sách bấm rồi gửi lại lượt đã chấm: điểm giữ nguyên như lần đầu
    b = client.post("/api/game/scores", json={"attemptId": attempt, "taps": ALL_TAPS}, headers=headers).json()
    assert b["id"] == a["id"] and b["score"] == a["score"]
    assert b["attempts"]["used"] == 1 and [r["score"] for r in b["leaderboard"]["rows"]] == [a["score"]]


def test_luot_tua_nhanh_bi_tu_choi_theo_dong_ho_may_chu(client: TestClient):
    headers = player(client, "a@example.com", "Aa")
    r = client.post("/api/game/scores", json={"attemptId": start(client, headers), "taps": ALL_TAPS, "playedSec": 999}, headers=headers)
    assert r.status_code == 422 and "ngắn" in r.json()["detail"]


def test_khong_nop_duoc_luot_cua_nguoi_khac_va_diem_tu_khai_vo_tac_dung(client: TestClient, after_song):
    a = player(client, "a@example.com", "Aa")
    b = player(client, "b@example.com", "Bb")
    attempt = start(client, a)
    assert client.post("/api/game/scores", json={"attemptId": attempt, "taps": ALL_TAPS}, headers=b).status_code == 404
    r = client.post("/api/game/scores", json={"attemptId": attempt, "taps": [], "score": 999999}, headers=a)
    assert r.status_code == 201 and r.json()["score"] == 0


def test_spam_mot_lan_bi_tu_choi(client: TestClient, after_song):
    headers = player(client, "a@example.com", "Aa")
    spam = [{"lane": 0, "t": 0.01 * i} for i in range(30)]
    assert client.post("/api/game/scores", json={"attemptId": start(client, headers), "taps": spam}, headers=headers).status_code == 422


def test_trung_biet_danh_bi_tu_choi(client: TestClient):
    player(client, "a@example.com", "Tiên Phan")
    other = bearer(register(client, "b@example.com"))
    assert client.put("/api/game/nickname", json={"nickname": "tiên phan"}, headers=other).status_code == 409
    assert client.put("/api/game/nickname", json={"nickname": "x"}, headers=other).status_code == 422


def test_bai_game_khong_hien_trong_thu_vien_ke_ca_admin(client: TestClient):
    headers = bearer(admin_token(client))
    assert game.GAME_SONG_ID not in [s["id"] for s in client.get("/api/songs", headers=headers).json()]
    assert game.GAME_SONG_ID not in [s["id"] for s in client.get("/api/songs", params={"mine": "true"}, headers=headers).json()]
    # Người thường không mở được bài
    other = bearer(register(client, "z@example.com"))
    assert client.get(f"/api/songs/{game.GAME_SONG_ID}", headers=other).status_code == 404


def test_xoa_bai_game_xoa_luon_luot_va_diem(client: TestClient, after_song):
    headers = player(client, "d@example.com", "Dd")
    client.post("/api/game/scores", json={"attemptId": start(client, headers), "taps": ALL_TAPS}, headers=headers)
    assert client.delete(f"/api/songs/{game.GAME_SONG_ID}", headers=bearer(admin_token(client))).status_code in (200, 204)


# --- Xuất danh sách người chơi cho admin (khách hỏi 2026-11-15) ---


def _read_xlsx(data: bytes) -> list[list[str]]:
    """Đọc lại file bằng zipfile + ElementTree (không cần openpyxl): mỗi hàng là danh sách chuỗi theo cột."""
    import io
    import zipfile
    from xml.etree import ElementTree as ET

    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        assert {"[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml"} <= set(z.namelist())
        for name in z.namelist():
            ET.fromstring(z.read(name))  # mọi phần đều là XML hợp lệ
        root = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    out = []
    for row in root.find("m:sheetData", ns):
        cells: dict[int, str] = {}
        for c in row:
            col = "".join(ch for ch in c.get("r") if ch.isalpha())
            idx = 0
            for ch in col:
                idx = idx * 26 + ord(ch) - 64
            t = c.find("m:is/m:t", ns)
            v = c.find("m:v", ns)
            cells[idx - 1] = t.text if t is not None else v.text
        out.append([cells.get(i, "") for i in range(max(cells) + 1)] if cells else [])
    return out


def test_xuat_danh_sach_nguoi_choi_chi_admin_co_email_dung_hang(client: TestClient, after_song):
    play(client, "xa@example.com", "Lech30", 0.03)
    play(client, "xb@example.com", "Tú Quyên", -0.01)
    quit_headers = player(client, "bo@example.com", "BoDo")
    start(client, quit_headers)
    player(client, "chuachoi@example.com", "ChuaChoi")  # chưa bấm Bắt đầu: không có trong danh sách

    assert client.get("/api/game/admin/players.xlsx").status_code == 401
    assert client.get("/api/game/admin/players.xlsx", headers=quit_headers).status_code == 403
    r = client.get("/api/game/admin/players.xlsx", headers=bearer(admin_token(client)))
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    assert "attachment" in r.headers["content-disposition"] and ".xlsx" in r.headers["content-disposition"]

    rows = _read_xlsx(r.content)
    assert rows[0] == game_router.PLAYERS_HEADER
    body = rows[1:]
    assert [(x[0], x[1], x[2]) for x in body] == [
        ("1", "Tú Quyên", "xb@example.com"),
        ("2", "Lech30", "xa@example.com"),
        ("", "BoDo", "bo@example.com"),
    ]
    assert body[0][3] == "14250" and float(body[0][4]) == pytest.approx(10, abs=0.1) and body[0][10] == "Đã có điểm"
    assert body[0][11] and body[0][12]  # có giờ bắt đầu và giờ nộp
    assert body[2][3] == "" and body[2][10].startswith("Bỏ dở") and body[2][13] == "1"


def test_xuat_danh_sach_so_cau_sql_khong_doi_theo_so_nguoi(client: TestClient, after_song):
    from sqlalchemy import event

    def count_queries(n: int) -> int:
        for i in range(n):
            play(client, f"q{n}-{i}@example.com", f"Q{n}x{i}", 0.01 * (i + 1))
        engine = client.app.state.engine  # type: ignore[attr-defined]
        seen: list[str] = []
        listener = lambda *a: seen.append(a[2])  # noqa: E731
        event.listen(engine, "before_cursor_execute", listener)
        try:
            with Session(engine) as s:
                game_router.players_rows(s)
        finally:
            event.remove(engine, "before_cursor_execute", listener)
        return len(seen)

    assert count_queries(1) == count_queries(4) == 3


def test_xlsx_thoat_ky_tu_xml_va_cong_thuc_la_chu():
    from app.services.xlsx import build_xlsx

    rows = _read_xlsx(build_xlsx(["A", "B"], [["<&>\"'", "=1+1"], [1.5, None], [True, "xy"]]))
    assert rows == [["A", "B"], ["<&>\"'", "=1+1"], ["1.5"], ["có", "xy"]]

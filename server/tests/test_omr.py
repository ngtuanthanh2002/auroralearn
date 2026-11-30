"""Đọc ảnh sheet (OMR): kiểm tra ảnh tải lên, đóng gói, ghép nhiều trang, hoàn tất job thủ công."""

from __future__ import annotations

import io
import zipfile

from music21 import clef, converter, meter, note, pitch, stream

from app.services import omr
from tests.conftest import admin_token, bearer, register

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 32
WEBP = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 20


def page_xml(midis: list[int], *, two_staves: bool = False) -> bytes:
    """Một trang MusicXML: mỗi nốt là một nốt đen, 4/4."""
    score = stream.Score()
    staves = [midis, [m - 24 for m in midis]] if two_staves else [midis]
    for k, pitches in enumerate(staves):
        part = stream.Part(id=f"P{k + 1}")
        m = stream.Measure(number=1)
        m.append(clef.TrebleClef() if k == 0 else clef.BassClef())
        m.append(meter.TimeSignature("4/4"))
        for i, midi in enumerate(pitches):
            if i and i % 4 == 0:
                part.append(m)
                m = stream.Measure(number=i // 4 + 1)
            m.append(note.Note(midi, quarterLength=1))
        part.append(m)
        score.insert(0, part)
    return omr._to_bytes(score)


def midis_of(xml: bytes) -> list[list[int]]:
    s = converter.parseData(xml.decode("utf-8"), format="musicxml")
    return [[n.pitch.midi for n in p.flatten().notes] for p in s.parts]


def test_image_ext_by_magic_bytes():
    assert omr.image_ext(PNG) == "png"
    assert omr.image_ext(JPEG) == "jpg"
    assert omr.image_ext(WEBP) == "webp"
    assert omr.image_ext(b"<svg xmlns=...") is None
    assert omr.image_ext(b"%PDF-1.7") is None


def test_input_zip_keeps_page_order():
    data = omr.build_input_zip([JPEG, PNG, WEBP])
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        assert zf.namelist() == ["page-01.jpg", "page-02.png", "page-03.webp"]
        assert zf.read("page-02.png") == PNG


def test_merge_pages_appends_measures_in_order():
    merged = omr.merge_pages([page_xml([60, 62, 64, 65]), page_xml([67, 69, 71, 72, 74, 76, 77, 79])])
    assert midis_of(merged) == [[60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79]]
    s = converter.parseData(merged.decode("utf-8"), format="musicxml")
    assert [m.number for m in s.parts[0].getElementsByClass(stream.Measure)] == [1, 2, 3]


def test_merge_pages_pads_missing_staff_with_rests():
    # Trang 1 hai khuông, trang 2 chỉ đọc được một khuông: khuông dưới phải lấp nghỉ để hai bè không lệch nhau
    merged = omr.merge_pages([page_xml([60, 62, 64, 65], two_staves=True), page_xml([67, 69, 71, 72])])
    s = converter.parseData(merged.decode("utf-8"), format="musicxml")
    upper, lower = s.parts
    assert [n.pitch.midi for n in upper.flatten().notes] == [60, 62, 64, 65, 67, 69, 71, 72]
    assert [n.pitch.midi for n in lower.flatten().notes] == [36, 38, 40, 41]
    assert upper.highestTime == lower.highestTime == 8.0


def test_song_json_from_pages_builds_omr_song():
    song_json, xml = omr.song_json_from_pages([page_xml([60, 62, 64, 65])], title="Trang thử", artist=None)
    import json

    song = json.loads(song_json)
    assert song["meta"]["source"] == "omr" and song["meta"]["title"] == "Trang thử"
    assert sorted(n["midi"] for t in song["tracks"] for n in t["notes"]) == [60, 62, 64, 65]
    assert xml.startswith(b"<?xml")


def _post(client, token, files, **form):
    return client.post(
        "/api/songs/omr",
        files=[("files", (name, data, "application/octet-stream")) for name, data in files],
        data={"rightsConfirmed": "true", **form},
        headers=bearer(token),
    )


def test_submit_sheet_images_creates_omr_job(client):
    token = register(client)
    r = _post(client, token, [("trang1.jpg", JPEG), ("image.png", PNG)])
    assert r.status_code == 202, r.text
    job = r.json()
    assert job["kind"] == "omr" and job["status"] == "queued"
    assert job["title"] == "trang1"
    assert job["timings"]["pages"] == 2
    storage = client.app.state.storage
    with zipfile.ZipFile(io.BytesIO(storage.read_bytes(f"jobs/{job['id']}/input.zip"))) as zf:
        assert zf.namelist() == ["page-01.jpg", "page-02.png"]


def test_pasted_image_gets_default_title(client):
    token = register(client)
    r = _post(client, token, [("image.png", PNG)])
    assert r.json()["title"] == "Bài từ ảnh sheet"


def test_rejects_non_image_even_with_image_extension(client):
    token = register(client)
    r = _post(client, token, [("trang1.png", b"<html>not an image</html>")])
    assert r.status_code == 415
    assert "Trang 1" in r.json()["detail"]


def test_rejects_too_many_pages_and_too_large(client):
    token = register(client)
    settings = client.app.state.settings
    r = _post(client, token, [(f"p{i}.png", PNG) for i in range(settings.max_omr_pages + 1)])
    assert r.status_code == 422
    big = PNG + b"\x00" * int(settings.max_omr_image_mb * 1024 * 1024)
    r = _post(client, token, [("p.png", big)])
    assert r.status_code == 413


def test_omr_shares_monthly_analysis_quota(client):
    client.app.state.settings = client.app.state.settings.model_copy(update={"free_audio_jobs": 2})
    token = register(client)
    limit = client.app.state.settings.free_audio_jobs
    for _ in range(limit):
        assert _post(client, token, [("p.png", PNG)]).status_code == 202
    r = _post(client, token, [("p.png", PNG)])
    assert r.status_code == 402
    assert "ảnh sheet" in r.json()["detail"]


def test_requires_login(client):
    r = client.post("/api/songs/omr", files=[("files", ("p.png", PNG, "image/png"))])
    assert r.status_code == 401


def test_manual_result_for_omr_job_uses_musicxml(client):
    token = register(client)
    job = _post(client, token, [("Bai hoc.png", PNG)]).json()
    admin = admin_token(client)
    url = f"/api/jobs/{job['id']}/result"
    # Job ảnh sheet không nhận song.json thay cho MusicXML
    r = client.post(url, files={"song": ("song.json", b"{}", "application/json")}, headers=bearer(admin))
    assert r.status_code == 422
    r = client.post(
        url,
        files={"musicxml": ("song.musicxml", page_xml([60, 64, 67, 72]), "application/xml")},
        headers=bearer(admin),
    )
    assert r.status_code == 200, r.text
    done = r.json()
    assert done["status"] == "succeeded"
    song = client.get(f"/api/songs/{done['songId']}", headers=bearer(token)).json()
    assert song["meta"]["source"] == "omr" and song["meta"]["title"] == "Bai hoc"
    assert sorted(n["midi"] for t in song["tracks"] for n in t["notes"]) == [60, 64, 67, 72]
    # Cam kết quyền lúc gửi ảnh được chuyển sang bài hát
    from sqlmodel import Session

    from app.models import SongRecord

    with Session(client.app.state.engine) as s:
        assert s.get(SongRecord, done["songId"]).rights_confirmed_at is not None


def test_key_signature_raises_notes_in_key():
    """Bộ khóa 2 dấu thăng: mọi nốt Fa và Đô không có dấu hóa in kèm thành Fa# và Đô#, nốt khác giữ nguyên."""
    merged = omr.merge_pages([page_xml([60, 62, 64, 65])], 2)  # Đô Rê Mi Fa
    assert midis_of(merged) == [[61, 62, 64, 66]]
    s = converter.parseData(merged.decode("utf-8"), format="musicxml")
    assert [k.sharps for k in s.recurse().getElementsByClass("KeySignature")][:1] == [2]


def test_key_signature_flats_and_zero():
    assert midis_of(omr.merge_pages([page_xml([71, 72])], -1)) == [[70, 72]]  # 1 dấu giáng: Si -> Si giáng
    assert midis_of(omr.merge_pages([page_xml([71, 72])], 0)) == [[71, 72]]  # không khai bộ khóa -> giữ nguyên


def test_key_signature_keeps_printed_accidentals():
    """Dấu hóa in sẵn trên bản nhạc thắng bộ khóa: Đô# không thành thăng kép, Fa có dấu bình vẫn là Fa."""
    score = stream.Score()
    part = stream.Part(id="P1")
    m = stream.Measure(number=1)
    m.append(meter.TimeSignature("4/4"))
    sharp = note.Note(61, quarterLength=1)  # Đô# đã ghi rõ
    sharp.pitch.accidental.displayStatus = True
    m.append(sharp)
    natural = note.Note(65, quarterLength=1)  # Fa có dấu bình in rõ
    natural.pitch.accidental = pitch.Accidental("natural")
    natural.pitch.accidental.displayStatus = True
    m.append(natural)
    part.append(m)
    score.insert(0, part)
    assert midis_of(omr.merge_pages([omr._to_bytes(score)], 2)) == [[61, 65]]


def test_omr_job_stores_key_signature(client):
    token = bearer(register(client, "keysig@example.com"))
    r = client.post(
        "/api/songs/omr",
        files=[("files", ("trang.png", PNG, "image/png"))],
        data={"rightsConfirmed": "true", "keyFifths": "2"},
        headers=token,
    )
    assert r.status_code == 202, r.text
    assert r.json()["timings"]["keyFifths"] == 2

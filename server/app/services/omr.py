"""Đọc ảnh sheet thành bài hát (OMR): kiểm tra ảnh tải lên, đóng gói gửi Kaggle, ghép kết quả nhiều trang.

Nhận dạng chạy trên Kaggle bằng oemer 0.1.8 (giấy phép MIT; model được huấn luyện trên dữ liệu có điều khoản
phi thương mại, user chấp nhận rủi ro ngày 2026-09-19, xem docs/19.09.26.md). Server chỉ:
  1) kiểm tra ảnh theo chữ ký đầu file (không tin phần mở rộng, không cần Pillow);
  2) nén các trang thành input.zip theo đúng thứ tự người dùng chọn;
  3) nhận về một file MusicXML mỗi trang, ghép thành một bản nhạc rồi dựng Song như khi nhập MusicXML.
"""

from __future__ import annotations

import copy
import io
import tempfile
import zipfile
from pathlib import Path

from app.services.importer import ScoreImportError

# Chữ ký đầu file (magic bytes) theo đặc tả từng định dạng.
_PNG = b"\x89PNG\r\n\x1a\n"
_JPEG = b"\xff\xd8\xff"


def image_ext(data: bytes) -> str | None:
    """Trả phần mở rộng thật của ảnh (png/jpg/webp) hoặc None nếu không phải ảnh được hỗ trợ."""
    if data.startswith(_PNG):
        return "png"
    if data.startswith(_JPEG):
        return "jpg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def build_input_zip(pages: list[bytes]) -> bytes:
    """Nén các trang thành page-01.png, page-02.jpg... (thứ tự = thứ tự trang). Ảnh đã nén sẵn nên dùng STORED."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as zf:
        for i, data in enumerate(pages, start=1):
            ext = image_ext(data)
            if ext is None:
                raise ValueError(f"Trang {i} không phải ảnh PNG/JPEG/WebP")
            zf.writestr(f"page-{i:02d}.{ext}", data)
    return buf.getvalue()


def merge_pages(pages: list[bytes], key_fifths: int = 0) -> bytes:
    """Ghép MusicXML của nhiều trang thành một bản nhạc (nối ô nhịp của từng bè theo thứ tự trang).

    Khuông thứ k của mọi trang được coi là cùng một bè (sheet piano luôn giữ thứ tự khóa Sol trên, khóa Fa dưới).
    Trang có ít khuông hơn thì bè thiếu được lấp bằng ô nghỉ đúng độ dài để các bè không lệch nhau.

    `key_fifths`: số dấu hóa ở bộ khóa người dùng khai báo (dương = thăng, âm = giáng, xem `apply_key_signature`).
    """
    from music21 import converter, note, stream

    if not pages:
        raise ScoreImportError("Không có trang nào đọc được")
    scores = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, data in enumerate(pages, start=1):
            path = Path(tmp) / f"page-{i:02d}.musicxml"
            path.write_bytes(data)
            try:
                parsed = converter.parse(str(path))
            except Exception as e:  # noqa: BLE001 - music21 ném nhiều loại lỗi
                raise ScoreImportError(f"Trang {i}: MusicXML không đọc được ({e})") from e
            if isinstance(parsed, stream.Part):
                wrapped = stream.Score()
                wrapped.insert(0, parsed)
                parsed = wrapped
            scores.append(parsed)
    if len(scores) == 1:
        return _to_bytes(apply_key_signature(scores[0], key_fifths))

    n_parts = max(len(s.parts) for s in scores)
    merged = stream.Score()
    first_parts = list(scores[0].parts)
    for k in range(n_parts):
        base = first_parts[k] if k < len(first_parts) else None
        part = stream.Part(id=(base.id if base is not None else f"P{k + 1}"))
        if base is not None and base.partName:
            part.partName = base.partName
        number = 0
        for s in scores:
            parts = list(s.parts)
            if k < len(parts):
                measures = list(parts[k].getElementsByClass(stream.Measure))
            else:
                # Lấp bằng ô nghỉ theo độ dài ô nhịp của bè đầu tiên trên trang đó
                measures = []
                for ref in parts[0].getElementsByClass(stream.Measure):
                    m = stream.Measure()
                    m.append(note.Rest(quarterLength=float(ref.duration.quarterLength) or 4.0))
                    measures.append(m)
            for m in measures:
                number += 1
                m2 = copy.deepcopy(m)
                m2.number = number
                part.append(m2)
        merged.insert(0, part)
    return _to_bytes(apply_key_signature(merged, key_fifths))


def apply_key_signature(score, fifths: int):
    """Áp bộ khóa (dấu hóa đầu bản nhạc) cho các nốt oemer đọc ra, trả lại chính `score` đã sửa.

    LÝ DO (khách báo 2026-09-20): sheet "Ba kể con nghe" ở giọng Rê trưởng (2 dấu thăng) nhưng MusicXML oemer trả về
    có `<fifths>0</fifths>` và MỌI nốt đều `<alter>0</alter>` - không một nốt thăng nào, nên bài phát ra sai cao độ ở
    tất cả nốt Fa và Đô. oemer có thuật toán dò bộ khóa (README) nhưng trên ảnh của khách nó không ra, và server không
    tự đoán được từ nốt đã sai. Vì vậy người dùng khai báo bộ khóa lúc tải ảnh lên.

    Chỉ nâng/hạ nốt KHÔNG có dấu hóa in kèm: nốt nào oemer đã đọc ra dấu thăng/giáng/bình riêng thì giữ nguyên, đúng
    như cách đọc bản nhạc (dấu hóa bất thường thắng bộ khóa). `fifths` = 0 thì không đụng gì.
    """
    if not fifths:
        return score
    from music21 import chord, key, note, stream

    ks = key.KeySignature(int(fifths))
    parts = list(score.getElementsByClass(stream.Part)) or [score]
    for part in parts:
        # Thay bộ khóa cũ (oemer ghi 0 dấu) bằng bộ khóa người dùng khai, để bản nhạc xuất ra hiện đúng số dấu hóa
        # ở đầu khuông thay vì viết dấu thăng trước từng nốt.
        for old_ks in list(part.recurse().getElementsByClass(key.KeySignature)):
            site = old_ks.activeSite
            if site is not None:
                site.remove(old_ks)
        first = list(part.getElementsByClass(stream.Measure))[:1] or [part]
        for measure in first:
            measure.insert(0, key.KeySignature(int(fifths)))
        for el in part.recurse().notes:
            pitches = [el.pitch] if isinstance(el, note.Note) else list(el.pitches) if isinstance(el, chord.Chord) else []
            for p in pitches:
                if p.accidental is not None and p.accidental.name != "natural":
                    continue  # nốt đã có dấu thăng/giáng in trên bản nhạc
                if p.accidental is not None and p.accidental.displayStatus:
                    continue  # dấu bình in rõ ràng -> giữ nốt tự nhiên
                acc = ks.accidentalByStep(p.step)
                if acc is not None:
                    p.accidental = acc
                    # Dấu hóa đã nằm ở bộ khóa nên không in lại trước từng nốt.
                    p.accidental.displayStatus = False
    return score


def _to_bytes(score) -> bytes:
    from music21.musicxml.m21ToXml import GeneralObjectExporter

    return GeneralObjectExporter(score).parse()


def song_json_from_pages(pages: list[bytes], *, title: str, artist: str | None, key_fifths: int = 0) -> tuple[bytes, bytes]:
    """Ghép các trang rồi dựng Song như khi nhập MusicXML. Trả (song.json, MusicXML đã ghép)."""
    from app.models import new_id
    from app.services import analyzer_bridge
    from app.services.importer import parse_musicxml

    merged = merge_pages(pages, key_fifths)
    imported = parse_musicxml(merged, ".musicxml")
    song = analyzer_bridge.build_song(imported, song_id=new_id(), title=title, source="omr", artist=artist)
    return song.model_dump_json().encode("utf-8"), merged

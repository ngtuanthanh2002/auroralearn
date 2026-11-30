"""Tạo bộ ảnh sheet CÓ ĐÁP ÁN để đo độ chính xác đọc ảnh sheet (OMR) bằng oemer.

Nguồn nhạc: hợp xướng Bach trong kho music21 (tác phẩm đã hết bản quyền). Mỗi bài lấy 8 ô nhịp đầu, dựng 2 loại trang:
  melody-XX: một khuông, bè soprano (giống sheet giai điệu).
  piano-XX : hai khuông kiểu piano: khóa Sol = soprano + alto, khóa Fa = tenor + bass (gộp thành hợp âm).
Mỗi trang vẽ bằng Verovio ra SVG; `render_png.js` (Playwright) chụp SVG thành PNG; `distort.py` tạo bản giả lập ảnh chụp
điện thoại. Đáp án ghi ra gt/<ten>.json: danh sách nốt {midi, onset (nốt đen, tính từ đầu trang), measure}.

Chạy trong venv đo (music21 10.5.0, verovio 6.3.0):
  python tools/omr-eval/make_dataset.py --out D:/tmp/omr-eval --count 12
"""

from __future__ import annotations

import argparse
import copy
import json
import random
from pathlib import Path

import verovio
from music21 import chord, clef, corpus, layout, note, stream


def first_measures(part: stream.Part, n: int) -> stream.Part:
    return part.measures(1, n)


def gt_notes(score: stream.Score) -> list[dict]:
    out = []
    for p in score.parts:
        for el in p.flatten().notes:
            if el.duration.isGrace:
                continue
            # Nốt nối dây (tie) chỉ tính lần đánh đầu tiên
            if el.tie is not None and el.tie.type in ("stop", "continue"):
                continue
            m = el.getContextByClass(stream.Measure)
            for pitch in el.pitches:
                out.append({"midi": int(pitch.midi), "onset": float(el.getOffsetInHierarchy(score)), "measure": int(m.number) if m else 0})
    return sorted(out, key=lambda x: (x["onset"], x["midi"]))


def piano_reduction(src: stream.Score, n: int) -> stream.Score:
    parts = [first_measures(p, n) for p in src.parts[:4]]
    treble = stream.Score([parts[0], parts[1]]).chordify()
    bass = stream.Score([parts[2], parts[3]]).chordify()
    out = stream.Score()
    for cp, c, name in ((treble, clef.TrebleClef(), "Tay phải"), (bass, clef.BassClef(), "Tay trái")):
        part = stream.Part(id=name)
        for m in cp.getElementsByClass(stream.Measure):
            m2 = stream.Measure(number=m.number)
            for el in m.notesAndRests:
                m2.insert(el.offset, el)
            part.append(m2)
        # chordify bỏ mất hóa biểu và số chỉ nhịp: lấy lại từ bản gốc (sheet thật luôn có)
        first = part.getElementsByClass(stream.Measure).first()
        first.insert(0, c)
        ks = src.parts[0].recurse().getElementsByClass("KeySignature").first()
        ts = src.parts[0].recurse().getElementsByClass("TimeSignature").first()
        if ks is not None:
            first.insert(0, copy.deepcopy(ks))
        if ts is not None:
            first.insert(0, copy.deepcopy(ts))
        out.insert(0, part)
    out.insert(0, layout.StaffGroup(list(out.parts), symbol="brace"))
    return out


def melody(src: stream.Score, n: int) -> stream.Score:
    s = stream.Score()
    s.insert(0, first_measures(src.parts[0], n))
    return s


def render_svg(score: stream.Score, path: Path) -> None:
    xml_path = path.with_suffix(".musicxml")
    score.write("musicxml", fp=str(xml_path))
    tk = verovio.toolkit()
    tk.setOptions({"pageWidth": 2100, "pageHeight": 2970, "scale": 45, "adjustPageHeight": True, "footer": "none", "header": "none"})
    tk.loadFile(str(xml_path))
    if tk.getPageCount() != 1:
        raise ValueError(f"{path.name}: {tk.getPageCount()} trang (cần 1)")
    path.with_suffix(".svg").write_text(tk.renderToSVG(1), encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--count", type=int, default=12)
    ap.add_argument("--measures", type=int, default=8)
    args = ap.parse_args()
    out = Path(args.out)
    (out / "svg").mkdir(parents=True, exist_ok=True)
    (out / "gt").mkdir(parents=True, exist_ok=True)

    paths = sorted(corpus.getComposer("bach"), key=str)
    rng = random.Random(0)
    rng.shuffle(paths)
    made = []
    for p in paths:
        if len(made) >= args.count:
            break
        try:
            src = corpus.parse(p)
            if len(src.parts) < 4:
                continue
            for kind, score in (("melody", melody(src, args.measures)), ("piano", piano_reduction(src, args.measures))):
                name = f"{kind}-{len(made):02d}"
                render_svg(score, out / "svg" / name)
                (out / "gt" / f"{name}.json").write_text(
                    json.dumps({"source": Path(str(p)).name, "notes": gt_notes(score)}, ensure_ascii=False), encoding="utf-8"
                )
            made.append(Path(str(p)).name)
            print(len(made), Path(str(p)).name)
        except Exception as e:  # noqa: BLE001 - bỏ bài không dựng được, ghi lý do
            print("bo qua", Path(str(p)).name, e)
    (out / "index.json").write_text(json.dumps(made, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

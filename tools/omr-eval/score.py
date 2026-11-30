"""Chấm kết quả oemer so với đáp án (gt/<ten>.json do make_dataset.py tạo).

Hai thước đo, báo riêng cho trang sạch (clean) và ảnh chụp giả lập (photo), riêng giai điệu 1 khuông và piano 2 khuông:
  1) note-F: nốt đúng khi ĐÚNG cao độ VÀ ĐÚNG vị trí (nốt đen tính từ đầu trang, lệch <= 0.01). Chặt: sai một số chỉ
     nhịp hay thiếu một nốt làm lệch mọi nốt phía sau.
  2) measure-F: so tập cao độ TRONG TỪNG Ô NHỊP (không xét vị trí trong ô). Cho biết đọc đúng bao nhiêu nốt khi bỏ qua
     lỗi lệch thời gian.
Trang oemer không đọc được (lỗi / không ra file) tính là 0 nốt đúng (không bỏ ra khỏi mẫu số).
Mốc so sánh: "đoán toàn bộ trang là nốt của trang khác" (xáo đáp án giữa các trang) để biết con số có ý nghĩa.

  python tools/omr-eval/score.py --gt D:/tmp/omr-eval/svg --out D:/tmp/omr-eval-out
"""

from __future__ import annotations

import argparse
import json
import random
from collections import Counter
from pathlib import Path

from music21 import converter, stream


def omr_notes(path: Path) -> list[dict]:
    score = converter.parse(str(path))
    out = []
    for p in score.parts:
        for el in p.flatten().notes:
            if el.duration.isGrace:
                continue
            m = el.getContextByClass(stream.Measure)
            # Dấu nối xét THEO TỪNG NỐT (trong hợp âm mỗi nốt có dấu nối riêng): chỉ tính lần đánh đầu tiên.
            members = el.notes if el.isChord else [el]
            for n in members:
                tie = n.tie if n.tie is not None else el.tie
                if tie is not None and tie.type in ("stop", "continue"):
                    continue
                out.append({"midi": int(n.pitch.midi), "onset": float(el.getOffsetInHierarchy(score)), "measure": int(m.number) if m else 0})
    return out


def f_score(tp: int, n_ref: int, n_est: int) -> tuple[float, float, float]:
    p = tp / n_est if n_est else 0.0
    r = tp / n_ref if n_ref else 0.0
    return p, r, (2 * p * r / (p + r) if p + r else 0.0)


def note_tp(ref: list[dict], est: list[dict]) -> int:
    used = [False] * len(est)
    tp = 0
    for r in ref:
        for i, e in enumerate(est):
            if not used[i] and e["midi"] == r["midi"] and abs(e["onset"] - r["onset"]) <= 0.01:
                used[i] = True
                tp += 1
                break
    return tp


def measure_tp(ref: list[dict], est: list[dict]) -> int:
    rc = Counter((r["measure"], r["midi"]) for r in ref)
    ec = Counter((e["measure"], e["midi"]) for e in est)
    return sum(min(v, ec[k]) for k, v in rc.items())


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gt", required=True, help="Thư mục chứa đáp án <ten>.musicxml (thư mục svg/ của make_dataset.py)")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    gt_dir, out_dir = Path(args.gt), Path(args.out)
    results = json.loads((out_dir / "results.json").read_text(encoding="utf-8"))
    info = results.get("info", {})
    # Đáp án đọc từ CHÍNH file MusicXML bằng cùng hàm với kết quả đoán, để hai bên nhất quán (lần đầu tính đáp án từ bản
    # trong bộ nhớ: tự so đáp án với chính nó trên trang piano chỉ ra 0.81 vì dấu nối trong hợp âm).
    gts = {p.stem: omr_notes(p) for p in gt_dir.glob("*.musicxml")}

    groups: dict[str, dict] = {}
    times = []
    for item in results["items"]:
        key = f"{item['variant']}/{item['name'].split('-')[0]}"
        g = groups.setdefault(key, {"pages": 0, "failed": 0, "ref": 0, "est": 0, "tpN": 0, "tpM": 0, "shufTp": 0})
        ref = gts[item["name"]]
        g["pages"] += 1
        g["ref"] += len(ref)
        if not item.get("ok"):
            g["failed"] += 1
            continue
        times.append(item.get("try1Sec") or item.get("try0Sec"))
        xml = next((out_dir / "out" / item["variant"] / item["name"]).glob("*.musicxml"))
        est = omr_notes(xml)
        g["est"] += len(est)
        g["tpN"] += note_tp(ref, est)
        g["tpM"] += measure_tp(ref, est)
        # Mốc: đáp án của một trang khác cùng loại
        others = [k for k in gts if k.split("-")[0] == item["name"].split("-")[0] and k != item["name"]]
        other = gts[random.Random(item["name"]).choice(others)]
        g["shufTp"] += measure_tp(other, est)

    print(json.dumps(info, ensure_ascii=False))
    if times:
        s = sorted(times)
        print(f"thời gian mỗi trang (s): trung vị {s[len(s) // 2]}, lớn nhất {s[-1]}")
    for key, g in sorted(groups.items()):
        pn = f_score(g["tpN"], g["ref"], g["est"])
        pm = f_score(g["tpM"], g["ref"], g["est"])
        ps = f_score(g["shufTp"], g["ref"], g["est"])
        print(
            f"{key:14s} trang {g['pages']:2d} (lỗi {g['failed']}) | nốt đáp án {g['ref']:4d} đoán {g['est']:4d} | "
            f"note-F {pn[2]:.3f} (P {pn[0]:.3f} R {pn[1]:.3f}) | measure-F {pm[2]:.3f} | mốc xáo measure-F {ps[2]:.3f}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

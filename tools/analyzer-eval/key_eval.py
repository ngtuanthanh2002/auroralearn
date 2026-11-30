"""Đo nhận dạng giọng (key) của analyzer trên MIDI MAESTRO v3.0.0 (nhãn giọng lấy từ tên bài có "in X major/minor").

Dữ liệu: https://magenta.withgoogle.com/datasets/maestro - giấy phép CC BY-NC-SA 4.0, CHỈ dùng nội bộ để đo,
không train, không đưa vào sản phẩm, không commit dữ liệu vào repo.

Cách đo (tránh tự khớp dữ liệu kiểm tra):
- Ứng viên = bộ profile × cách tính trọng số nốt × đoạn nhạc dùng để ước lượng.
  Profile: bộ analyzer đang dùng (gọi thẳng `pianoai_analyzer.theory.key`) và 5 bộ của music21
  (KrumhanslSchmuckler, AardenEssen, BellmanBudge, TemperleyKostkaPayne, SimpleWeights - lấy bằng `getWeights`).
- Chọn cấu hình tốt nhất trên split `train`, báo kết quả trên split `test` (và `validation`).
- Chỉ số: tỉ lệ đúng tuyệt đối và `mir_eval.key.weighted_score` (trọng số theo mir_eval, không tự đặt).
- Mốc so sánh: cấu hình analyzer đang dùng (profile analyzer, đếm số nốt, toàn bộ nốt).

Kết quả 2026-09-15 (725 bản ghi: train 540, test 110, validation 75):
- KrumhanslSchmuckler + độ dài × velocity (analyzer cũ): test đúng 77.3% (weighted 0.839), validation 72.0% (0.783).
- SimpleWeights + đếm số nốt + toàn bài (tốt nhất trên train, 82.0%): test 85.5% (0.886), validation 88.0% (0.913).
  -> analyzer đổi sang cấu hình này.

Hạn chế: tên bài chỉ ghi giọng chính; bài dài/nhiều chương có chuyển giọng nên nhãn có nhiễu - vì vậy đo thêm đoạn đầu.

Dùng (Python có pretty_midi, music21, mir_eval, numpy; ví dụ server/.venv):
  python tools/analyzer-eval/key_eval.py --maestro D:/tmp/maestro
"""
from __future__ import annotations

import argparse
import csv
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import mir_eval
import numpy as np
import pretty_midi
from music21.analysis import discrete as m21

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "analyzer"))
from pianoai_analyzer.theory.key import MAJOR_PROFILE, MINOR_PROFILE  # noqa: E402

TITLE_KEY = re.compile(r"\bin ([A-G])(?:[- ](flat|sharp))? (major|minor)\b", re.I)
PC_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
LETTER_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
WINDOWS = {"30s": 30.0, "60s": 60.0, "full": None}
WEIGHTINGS = ("dur*vel", "dur", "count")


def title_key(title: str) -> tuple[int, str] | None:
    m = TITLE_KEY.search(title)
    if not m:
        return None
    pc = LETTER_PC[m.group(1).upper()]
    acc = (m.group(2) or "").lower()
    pc = (pc + (1 if acc == "sharp" else -1 if acc == "flat" else 0)) % 12
    return pc, m.group(3).lower()


def mir_label(pc: int, mode: str) -> str:
    return f"{PC_SHARP[pc]} {mode}"


def profiles() -> dict[str, tuple[np.ndarray, np.ndarray]]:
    out = {"analyzer": (np.asarray(MAJOR_PROFILE, float), np.asarray(MINOR_PROFILE, float))}
    for cls in (m21.KrumhanslSchmuckler, m21.AardenEssen, m21.BellmanBudge, m21.TemperleyKostkaPayne, m21.SimpleWeights):
        a = cls()
        out[cls.__name__] = (np.asarray(a.getWeights("major"), float), np.asarray(a.getWeights("minor"), float))
    return out


def estimate(chroma: np.ndarray, prof: tuple[np.ndarray, np.ndarray]) -> tuple[int, str] | None:
    """Giống rank_keys của analyzer: Pearson giữa chroma và 24 profile xoay vòng."""
    if chroma.sum() <= 0 or np.std(chroma) == 0:
        return None
    best, best_r = None, -np.inf
    for mode, p in (("major", prof[0]), ("minor", prof[1])):
        for tonic in range(12):
            r = float(np.corrcoef(np.roll(p, tonic), chroma)[0, 1])
            if r > best_r:
                best, best_r = (tonic, mode), r
    return best


def chromas(midi_path: Path) -> dict[tuple[str, str], np.ndarray]:
    pm = pretty_midi.PrettyMIDI(str(midi_path))
    notes = [n for inst in pm.instruments if not inst.is_drum for n in inst.notes]
    out: dict[tuple[str, str], np.ndarray] = {}
    for wname, limit in WINDOWS.items():
        for weighting in WEIGHTINGS:
            c = np.zeros(12)
            for n in notes:
                if limit is not None and n.start >= limit:
                    continue
                end = n.end if limit is None else min(n.end, limit)
                dur = max(end - n.start, 0.0)
                vel = max(n.velocity / 127.0, 0.05)  # giống pitch_class_histogram của analyzer (velocity tối thiểu 0.05)
                w = dur * vel if weighting == "dur*vel" else dur if weighting == "dur" else 1.0
                c[n.pitch % 12] += w
            out[(wname, weighting)] = c
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--maestro", required=True, help="Thư mục chứa maestro-v3.0.0.csv và thư mục maestro-v3.0.0/")
    args = ap.parse_args()
    root = Path(args.maestro)
    rows = list(csv.DictReader(open(root / "maestro-v3.0.0.csv", encoding="utf-8")))
    items = []
    for r in rows:
        k = title_key(r["canonical_title"])
        if k is None:
            continue
        path = root / "maestro-v3.0.0" / r["midi_filename"]
        if path.is_file():
            items.append((r["split"], r["canonical_title"], k, path))
    print(f"bản ghi có giọng trong tên: {len(items)} ({Counter(i[0] for i in items)})")

    profs = profiles()
    configs = [(p, w, win) for p in profs for w in WEIGHTINGS for win in WINDOWS]
    scores: dict[tuple, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    exact: dict[tuple, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    errors_kind: dict[tuple, Counter] = defaultdict(Counter)
    for idx, (split, title, (pc, mode), path) in enumerate(items):
        try:
            ch = chromas(path)
        except Exception as e:  # file MIDI hỏng: bỏ qua, ghi lại
            print("bỏ qua", path.name, e)
            continue
        ref = mir_label(pc, mode)
        for cfg in configs:
            est = estimate(ch[(cfg[2], cfg[1])], profs[cfg[0]])
            if est is None:
                scores[cfg][split].append(0.0)
                exact[cfg][split].append(0)
                continue
            s = float(mir_eval.key.weighted_score(ref, mir_label(*est)))
            scores[cfg][split].append(s)
            exact[cfg][split].append(int(est == (pc, mode)))
            if split == "test" and s < 1.0:
                errors_kind[cfg][{0.5: "quãng 5", 0.3: "giọng song song tương quan", 0.2: "cùng chủ âm khác thể"}.get(s, "khác")] += 1
        if (idx + 1) % 100 == 0:
            print(f"  đã xử lý {idx + 1}/{len(items)}")

    def mean(d, split):
        return float(np.mean(d[split])) if d[split] else float("nan")

    current = ("analyzer", "count", "full")
    ranked = sorted(configs, key=lambda c: mean(scores[c], "train"), reverse=True)
    print("\nTop 8 cấu hình theo weighted score trên TRAIN:")
    for c in ranked[:8]:
        print(f"  {c}: train {mean(scores[c], 'train'):.3f} (đúng {mean(exact[c], 'train'):.1%})")
    best = ranked[0]
    for label, cfg in (("HIỆN TẠI", current), ("TỐT NHẤT (chọn trên train)", best)):
        print(
            f"\n{label} {cfg}: TEST weighted {mean(scores[cfg], 'test'):.3f}, đúng {mean(exact[cfg], 'test'):.1%} "
            f"(n={len(scores[cfg]['test'])}); VALIDATION weighted {mean(scores[cfg], 'validation'):.3f}, "
            f"đúng {mean(exact[cfg], 'validation'):.1%}; loại lỗi trên test: {dict(errors_kind[cfg])}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())

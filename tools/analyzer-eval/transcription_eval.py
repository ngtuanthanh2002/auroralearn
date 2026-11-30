"""Đo analyzer trên audio MAESTRO v3.0.0 có MIDI chuẩn: chép nốt (mir_eval.transcription) + nhận giọng (mir_eval.key).

Giấy phép MAESTRO: CC BY-NC-SA 4.0 - CHỈ đo nội bộ, không train, không đưa vào sản phẩm, không commit dữ liệu.

Hai bước:
  1. prepare: chọn bản ghi (split test, tên bài có giọng, dài ≥ 70 s, lấy mẫu seed cố định), sinh thư mục kernel
     (kaggle_kernel.py đã điền SELECTION + kernel-metadata.json) để `kaggle kernels push`.
  2. score: đọc output kernel (`kaggle kernels output`) + MIDI chuẩn ở máy dev, in bảng kết quả.

Tập nốt được chấm (so với MIDI chuẩn trong SEGMENT_SEC giây đầu):
  - pipeline_raw: nốt basic-pitch trên stem Demucs other+bass (track "accompaniment", chưa lượng tử hóa) = toàn bộ nốt
    mà sản phẩm dùng.
  - mix_baseline: basic-pitch trên audio gốc, KHÔNG Demucs (mốc so sánh: Demucs có giúp gì với piano solo không).
  - song_accompaniment: track "Đệm" trong song.json (sau lượng tử hóa theo lưới beat) = nốt người dùng thấy.
  - melody (PROXY): track giai điệu thô so với skyline của MIDI chuẩn (MAESTRO không có nhãn giai điệu; skyline dùng
    đúng hàm của analyzer, nên chỉ đo chất lượng chép nốt cao nhất, không đo việc chọn giai điệu có đúng ý nhạc không).
Chỉ số chính: F-measure onset (dung sai 50 ms, cao độ 50 cent, mặc định mir_eval). Phụ: onset+offset (offset_ratio 0.2;
MIDI chuẩn KHÔNG kéo dài nốt theo pedal nên offset thấp là bình thường).
Giọng: meta.key của song.json vs giọng trong tên bài; kèm giọng analyzer tính trên MIDI chuẩn cùng đoạn (cận trên).

Dùng:
  python tools/analyzer-eval/transcription_eval.py prepare --maestro D:/tmp/maestro --out <thư mục kernel>
  python tools/analyzer-eval/transcription_eval.py score --maestro D:/tmp/maestro --results <thư mục eval>
"""
from __future__ import annotations

import argparse
import csv
import json
import random
import sys
from pathlib import Path

import mir_eval
import numpy as np
import pretty_midi

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / "analyzer"))
sys.path.insert(0, str(HERE))
from key_eval import mir_label, title_key  # noqa: E402
from pianoai_analyzer.theory.key import estimate_key_from_notes  # noqa: E402
from pianoai_analyzer.theory.melody import skyline_melody  # noqa: E402
from pianoai_analyzer.theory.notes import RawNote  # noqa: E402

SEGMENT_SEC = 60.0
N_PICK = 20
SEED = 0
KERNEL_ID = "kiennct2711/pianoai-analyzer-eval"
DATASETS = ["kiennct2711/pianoai-analyzer-code", "alonhaviv/the-maestro-dataset-v3-0-0"]
NAME_PC = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8,
           "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def select(maestro: Path) -> list[dict]:
    rows = [r for r in csv.DictReader(open(maestro / "maestro-v3.0.0.csv", encoding="utf-8"))
            if r["split"] == "test" and title_key(r["canonical_title"]) and float(r["duration"]) >= 70]
    rows.sort(key=lambda r: r["midi_filename"])
    out = []
    for i, r in enumerate(random.Random(SEED).sample(rows, N_PICK)):
        out.append({"id": f"m{i:02d}", "composer": r["canonical_composer"], "title": r["canonical_title"],
                    "key": mir_label(*title_key(r["canonical_title"])), "midi": r["midi_filename"], "audio": r["audio_filename"]})
    return out


def prepare(maestro: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    sel = select(maestro)
    src = (HERE / "kaggle_kernel.py").read_text(encoding="utf-8")
    marker = "SELECTION: list[dict] = []  # điền bởi transcription_eval.py prepare"
    assert marker in src
    src = src.replace(marker, "SELECTION: list[dict] = " + json.dumps(sel, ensure_ascii=False, indent=1))
    (out / "pianoai_analyzer_eval.py").write_text(src, encoding="utf-8")
    meta = {"id": KERNEL_ID, "title": "pianoai-analyzer-eval", "code_file": "pianoai_analyzer_eval.py", "language": "python",
            "kernel_type": "script", "is_private": True, "enable_gpu": True, "enable_internet": True,
            "machine_shape": "NvidiaTeslaT4", "dataset_sources": DATASETS, "competition_sources": [], "kernel_sources": [],
            "model_sources": []}
    (out / "kernel-metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    (out / "selection.json").write_text(json.dumps(sel, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Đã sinh kernel ({len(sel)} bản ghi) ở {out}")


# ------------------------------------------------------------------ chấm điểm
def ref_notes(midi_path: Path) -> list[RawNote]:
    pm = pretty_midi.PrettyMIDI(str(midi_path))
    out = []
    for inst in pm.instruments:
        if inst.is_drum:
            continue
        for n in inst.notes:
            if n.start >= SEGMENT_SEC:
                continue
            end = min(n.end, SEGMENT_SEC)
            if end > n.start:
                out.append(RawNote(n.pitch, n.start, end - n.start, n.velocity / 127.0))
    return sorted(out, key=lambda n: (n.start, n.midi))


def load_notes(path: Path, track: str | None = "*") -> list[RawNote]:
    rows = json.loads(path.read_text(encoding="utf-8"))
    return [RawNote(int(m), float(s), float(d), float(v), t) for m, s, d, v, t in rows
            if d > 0 and s < SEGMENT_SEC and (track == "*" or t == track)]


def to_arrays(notes: list[RawNote]) -> tuple[np.ndarray, np.ndarray]:
    if not notes:
        return np.zeros((0, 2)), np.zeros(0)
    iv = np.array([[n.start, n.start + n.duration] for n in notes])
    return iv, mir_eval.util.midi_to_hz(np.array([n.midi for n in notes], dtype=float))


def prf(ref: list[RawNote], est: list[RawNote], with_offset: bool) -> tuple[float, float, float, int, int]:
    ri, rp = to_arrays(ref)
    ei, ep = to_arrays(est)
    if len(ref) == 0 or len(est) == 0:
        return 0.0, 0.0, 0.0, len(ref), len(est)
    p, r, f, _ = mir_eval.transcription.precision_recall_f1_overlap(ri, rp, ei, ep, offset_ratio=0.2 if with_offset else None)
    return float(p), float(r), float(f), len(ref), len(est)


def key_label_to_mir(label: str | None) -> str | None:
    if not label:
        return None
    minor = label.endswith("m")
    name = label[:-1] if minor else label
    pc = NAME_PC.get(name)
    return None if pc is None else mir_label(pc, "minor" if minor else "major")


def score(maestro: Path, results: Path) -> None:
    sel = json.loads((results / "selection.json").read_text(encoding="utf-8")) if (results / "selection.json").exists() else select(maestro)
    status = {e["id"]: e for e in json.loads((results / "results.json").read_text(encoding="utf-8"))}
    sets = ("pipeline_raw", "mix_baseline", "song_accompaniment", "melody_proxy")
    per: dict[str, list[tuple]] = {s: [] for s in sets}
    per_off: dict[str, list[float]] = {s: [] for s in sets}
    key_rows = []
    times = []
    print(f"{'id':4} {'F onset: pipeline / audio gốc / song.json / giai điệu*':58} giọng: tên bài | analyzer | MIDI chuẩn")
    for item in sel:
        rid = item["id"]
        d = results / rid
        if not status.get(rid, {}).get("ok"):
            print(f"{rid}: LỖI {status.get(rid, {}).get('error')}")
            continue
        times.append(status[rid]["timings"])
        ref = ref_notes(maestro / "maestro-v3.0.0" / item["midi"])
        raw = load_notes(d / "raw_notes.json")
        song = json.loads((d / "song.json").read_text(encoding="utf-8"))
        song_acc = [RawNote(n["midi"], n["start"], n["duration"], n.get("velocity", 0.8)) for t in song["tracks"]
                    if t["role"] == "accompaniment" for n in t["notes"] if n["start"] < SEGMENT_SEC]
        est = {
            "pipeline_raw": [n for n in raw if n.track == "accompaniment"],
            "mix_baseline": load_notes(d / "mix_notes.json"),
            "song_accompaniment": song_acc,
            "melody_proxy": [n for n in raw if n.track == "melody"],
        }
        refs = {s: ref for s in sets}
        refs["melody_proxy"] = skyline_melody(ref)
        fs = []
        for s in sets:
            per[s].append(prf(refs[s], est[s], False))
            per_off[s].append(prf(refs[s], est[s], True)[2])
            fs.append(per[s][-1][2])
        truth = item["key"]
        got = key_label_to_mir(song["meta"].get("key"))
        gt_key = estimate_key_from_notes(ref)
        gt_label = mir_label(gt_key.tonic_pc, gt_key.mode) if gt_key else None
        key_rows.append((truth, got, gt_label))
        print(f"{rid:4} {' / '.join(f'{f:.3f}' for f in fs):58} {truth} | {got} | {gt_label}   ({item['composer']}: {item['title']})")

    n = len(key_rows)
    print(f"\nSố bản ghi chấm được: {n}/{len(sel)} (mỗi bản {SEGMENT_SEC:.0f} s đầu)")
    names = {"pipeline_raw": "Pipeline (Demucs other+bass -> basic-pitch, thô)", "mix_baseline": "basic-pitch trên audio gốc (không Demucs)",
             "song_accompaniment": "song.json track Đệm (đã lượng tử hóa)", "melody_proxy": "Giai điệu thô vs skyline MIDI chuẩn (PROXY)"}
    for s in sets:
        arr = np.array([x[:3] for x in per[s]])
        n_ref = sum(x[3] for x in per[s])
        n_est = sum(x[4] for x in per[s])
        print(f"- {names[s]}: onset P {arr[:, 0].mean():.3f} R {arr[:, 1].mean():.3f} F {arr[:, 2].mean():.3f} "
              f"(trung vị F {np.median(arr[:, 2]):.3f}, min {arr[:, 2].min():.3f}); onset+offset F {np.mean(per_off[s]):.3f}; "
              f"nốt chuẩn {n_ref}, nốt đoán {n_est}")
    for label, idx in (("analyzer trên audio (song.json)", 1), ("analyzer trên MIDI chuẩn cùng đoạn", 2)):
        ws = [float(mir_eval.key.weighted_score(t[0], t[idx])) if t[idx] else 0.0 for t in key_rows]
        exact = [t[0] == t[idx] for t in key_rows]
        print(f"- Giọng {label}: đúng {sum(exact)}/{n} ({np.mean(exact):.0%}), weighted {np.mean(ws):.3f}")
    agree = sum(t[1] == t[2] for t in key_rows)
    print(f"- Giọng audio trùng giọng MIDI chuẩn: {agree}/{n}")
    if times:
        for k in ("separate", "beats", "melody", "accompaniment", "total"):
            vals = [t.get(k) for t in times if t.get(k) is not None]
            if vals:
                print(f"- Thời gian {k} (T4, đoạn {SEGMENT_SEC:.0f} s): trung vị {np.median(vals):.1f} s, max {max(vals):.1f} s")


def quantize_study(maestro: Path, results: Path) -> None:
    """So sánh cách chia lưới lượng tử hóa trên nốt thô + lưới beat của kernel (không cần GPU).

    Chọn trên m00-m09, báo trên m10-m19 (tránh tự khớp dữ liệu kiểm tra).
    """
    from dataclasses import replace

    from pianoai_analyzer.theory.quantize import dedupe_notes, quantize_notes

    sel = json.loads((results / "selection.json").read_text(encoding="utf-8"))
    choices = (1, 2, 3, 4, 6, 8, 12, 16)

    def adaptive(beats: list[float], max_step: float) -> int:
        ibi = float(np.median(np.diff(beats)))
        return next((s for s in choices if ibi / s <= max_step), choices[-1])

    configs: dict[str, object] = {"raw": None, "fixed4": 4, "fixed8": 8, "fixed12": 12, "fixed16": 16}
    for ms in (0.1, 0.125, 0.15):
        configs[f"adapt{int(ms * 1000)}ms"] = ms
    scores: dict[str, dict[str, float]] = {c: {} for c in configs}
    for item in sel:
        d = results / item["id"]
        ref = ref_notes(maestro / "maestro-v3.0.0" / item["midi"])
        raw = [n for n in load_notes(d / "raw_notes.json") if n.track == "accompaniment"]
        beats = json.loads((d / "song.json").read_text(encoding="utf-8"))["beats"]
        for c, v in configs.items():
            if v is None:
                est = raw
            else:
                s = v if isinstance(v, int) else adaptive(beats, float(v))  # type: ignore[arg-type]
                est = dedupe_notes([replace(n, track="q") for n in quantize_notes(raw, beats, s)])
            scores[c][item["id"]] = prf(ref, est, False)[2]
    tune = [s["id"] for s in sel[: len(sel) // 2]]
    test = [s["id"] for s in sel[len(sel) // 2 :]]
    best = max((c for c in configs if c != "raw"), key=lambda c: np.mean([scores[c][i] for i in tune]))
    for c in configs:
        v = scores[c]
        mark = "  <- chọn trên tune" if c == best else ""
        print(f"{c:12} tune F {np.mean([v[i] for i in tune]):.3f}  test F {np.mean([v[i] for i in test]):.3f}  "
              f"min {min(v.values()):.3f}{mark}")


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p3 = sub.add_parser("quantize")
    p3.add_argument("--maestro", required=True)
    p3.add_argument("--results", required=True)
    p1 = sub.add_parser("prepare")
    p1.add_argument("--maestro", required=True)
    p1.add_argument("--out", required=True)
    p2 = sub.add_parser("score")
    p2.add_argument("--maestro", required=True)
    p2.add_argument("--results", required=True)
    a = ap.parse_args()
    if a.cmd == "prepare":
        prepare(Path(a.maestro), Path(a.out))
    elif a.cmd == "quantize":
        quantize_study(Path(a.maestro), Path(a.results))
    else:
        score(Path(a.maestro), Path(a.results))
    return 0


if __name__ == "__main__":
    sys.exit(main())

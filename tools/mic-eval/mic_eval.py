"""Chấm điểm đường nhận nốt qua micro: so nốt web nghe được với nhãn của bộ dữ liệu.

Cách làm:
1. `export_guzheng.py` xuất WAV + nhãn (onset, offset, cao độ, có chồng âm hay không).
2. `mic-record.js` cho Chrome nghe WAV đó như micro và ghi lại nốt mà web nhận (chạy đúng mã sản phẩm).
3. File này so hai bên bằng `mir_eval.transcription` (khớp theo onset, dung sai mặc định 100 ms, đúng cao độ).

Hai điều bắt buộc để con số trung thực:
- **Dò độ lệch thời gian**: micro giả bắt đầu phát không trùng mốc t0 của trang, nên thử các độ lệch trong khoảng
  [-2 s, +2 s] và lấy kết quả tốt nhất. Vì phép dò này có thể "vẽ" ra điểm cao giả tạo nên luôn báo kèm:
- **Mốc ngẫu nhiên**: giữ nguyên thời điểm, xáo cao độ (và một biến thể cao độ ngẫu nhiên trong tầm đàn). Nếu điểm
  thật không cao hơn hẳn mốc này thì phép đo không chứng minh được gì.

Dùng: python tools/mic-eval/mic_eval.py --export D:/tmp/guzheng/export
"""

from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

import mir_eval
import numpy as np

ONSET_TOLERANCE = 0.1  # giây
NOTE_LEN = 0.25  # độ dài giả định cho nốt web nhận được (chỉ để dựng interval cho mir_eval)


def to_arrays(notes: list[dict], key_on: str = "onset", key_midi: str = "midi", dur: float | None = None):
    if not notes:
        return np.zeros((0, 2)), np.zeros(0)
    iv = np.array([[n[key_on], n.get("offset", n[key_on] + (dur or NOTE_LEN))] for n in notes], dtype=float)
    iv[:, 1] = np.maximum(iv[:, 1], iv[:, 0] + 1e-3)
    hz = mir_eval.util.midi_to_hz(np.array([n[key_midi] for n in notes], dtype=float))
    return iv, hz


def score(ref: list[dict], est: list[dict]) -> tuple[float, float, float]:
    ri, rp = to_arrays(ref)
    ei, ep = to_arrays(est, key_on="time")
    if len(ref) == 0 or len(est) == 0:
        return 0.0, 0.0, 0.0
    # mir_eval không nhận thời gian âm; dịch cả hai bên cùng một lượng nên kết quả không đổi.
    dich = -min(float(ri.min()), float(ei.min()))
    if dich > 0:
        ri = ri + dich
        ei = ei + dich
    p, r, f, _ = mir_eval.transcription.precision_recall_f1_overlap(
        ri, rp, ei, ep, onset_tolerance=ONSET_TOLERANCE, offset_ratio=None
    )
    return float(p), float(r), float(f)


def best_offset(ref: list[dict], est: list[dict], lo=-2.0, hi=2.0, step=0.01) -> tuple[float, tuple[float, float, float]]:
    best = (0.0, (0.0, 0.0, 0.0))
    for k in range(int((hi - lo) / step) + 1):
        d = lo + k * step
        shifted = [{"time": n["time"] + d, "midi": n["midi"]} for n in est]
        s = score(ref, shifted)
        if s[2] > best[1][2]:
            best = (d, s)
    return best


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--export", required=True, help="Thư mục do export_guzheng.py tạo (có *.json nhãn và *-detected.json)")
    args = ap.parse_args()
    root = Path(args.export)
    index = json.loads((root / "index.json").read_text(encoding="utf-8"))

    rng = random.Random(0)
    tong = {"f": [], "f_mono": [], "f_baseline": [], "p": [], "r": [], "detected": 0, "ref": 0}
    print(f"{'bản ghi':10} {'nốt nhãn':9} {'nốt nhận':9} {'lệch (s)':9} {'P':>5} {'R':>5} {'F':>5} {'F đơn âm':>9} {'F ngẫu nhiên':>13}")
    for item in index:
        name = item["name"]
        det_file = root / f"{name}-detected.json"
        if not det_file.is_file():
            print(f"{name:10} chưa có file nhận nốt ({det_file.name})")
            continue
        labels = json.loads((root / f"{name}.json").read_text(encoding="utf-8"))["notes"]
        det = json.loads(det_file.read_text(encoding="utf-8"))
        # Thời gian trong log là performance.now(); quy về mốc lúc bật micro.
        est = [{"time": n["time"] - det["t0"], "midi": n["midi"]} for n in det["detected"]]

        delta, (p, r, f) = best_offset(labels, est)
        est_shift = [{"time": n["time"] + delta, "midi": n["midi"]} for n in est]

        mono_ref = [n for n in labels if n.get("mono")]
        _, _, f_mono = score(mono_ref, est_shift)

        # Mốc ngẫu nhiên: giữ thời điểm, xáo cao độ đã nhận
        pitches = [n["midi"] for n in est_shift]
        rng.shuffle(pitches)
        shuffled = [{"time": n["time"], "midi": m} for n, m in zip(est_shift, pitches)]
        _, _, f_base = score(labels, shuffled)

        tong["f"].append(f)
        tong["f_mono"].append(f_mono)
        tong["f_baseline"].append(f_base)
        tong["p"].append(p)
        tong["r"].append(r)
        tong["detected"] += len(est)
        tong["ref"] += len(labels)
        print(f"{name:10} {len(labels):9} {len(est):9} {delta:9.2f} {p:5.2f} {r:5.2f} {f:5.2f} {f_mono:9.2f} {f_base:13.2f}")

    if tong["f"]:
        print(
            f"\nTrung bình {len(tong['f'])} bản ghi: P {np.mean(tong['p']):.3f} R {np.mean(tong['r']):.3f} "
            f"F {np.mean(tong['f']):.3f} | F chỉ nốt đơn âm {np.mean(tong['f_mono']):.3f} | "
            f"F mốc ngẫu nhiên {np.mean(tong['f_baseline']):.3f}"
        )
        print(f"Tổng nốt nhãn {tong['ref']}, tổng nốt web nhận {tong['detected']} (dung sai onset {ONSET_TOLERANCE * 1000:.0f} ms, đúng cao độ)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

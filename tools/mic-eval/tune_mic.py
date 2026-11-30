"""Dò tham số bộ nhận cao độ qua micro, chọn trên một phần dữ liệu và báo trên phần còn lại.

Nguyên tắc: cấu hình được CHỌN trên các bản ghi "tune", con số công bố lấy trên các bản ghi "test" chưa từng dùng để
chọn. Luôn in kèm cấu hình mặc định hiện tại trên cùng tập test để biết thay đổi có thật sự tốt hơn không.

Dùng:
  set NODE_PATH=D:/project/PianoAI/tools/camera-eval/node_modules
  python tools/mic-eval/tune_mic.py --export D:/tmp/guzheng/export --tune 94,58 --test 7,86,14
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mic_eval import best_offset, score  # noqa: E402

HERE = Path(__file__).resolve().parent
RECORDER = HERE / "mic-record.js"

# Cấu hình thử: đi từ mặc định hiện tại tới các mức chặt hơn (ít nốt rác hơn nhưng dễ bỏ sót).
CONFIGS: list[dict] = [
    {},  # mặc định: minClarity 0.9, stableFrames 3, fft 2048, -40 dB
    {"minClarity": 0.95, "stableFrames": 4},
    {"minClarity": 0.97, "stableFrames": 5},
    {"minClarity": 0.93, "stableFrames": 3, "fftSize": 4096},
    {"minClarity": 0.9, "stableFrames": 5, "minVolumeDecibels": -30},
    {"minClarity": 0.95, "stableFrames": 3, "fftSize": 4096, "minVolumeDecibels": -35},
]


def ten_cau_hinh(cfg: dict) -> str:
    return "mặc định" if not cfg else ", ".join(f"{k}={v}" for k, v in cfg.items())


def ghi_am(base_url: str, wav: Path, out: Path, seconds: int, cfg: dict) -> dict:
    cmd = ["node", str(RECORDER), base_url, str(wav), str(out), str(seconds)]
    if cfg:
        cmd.append(json.dumps(cfg))
    env = {**os.environ}
    subprocess.run(cmd, check=True, capture_output=True, env=env)
    return json.loads(out.read_text(encoding="utf-8"))


def cham(export: Path, name: str, det: dict) -> tuple[float, float, float, int]:
    labels = json.loads((export / f"{name}.json").read_text(encoding="utf-8"))["notes"]
    est = [{"time": n["time"] - det["t0"], "midi": n["midi"]} for n in det["detected"]]
    _, (p, r, f) = best_offset(labels, est)
    return p, r, f, len(est)


def chay(export: Path, names: list[str], cfg: dict, base_url: str, seconds: int, tag: str) -> dict:
    ps, rs, fs, sonot = [], [], [], 0
    for name in names:
        out = export / f"{name}-{tag}.json"
        det = ghi_am(base_url, export / f"{name}.wav", out, seconds, cfg)
        p, r, f, n = cham(export, name, det)
        ps.append(p)
        rs.append(r)
        fs.append(f)
        sonot += n
    n = len(fs) or 1
    return {"P": sum(ps) / n, "R": sum(rs) / n, "F": sum(fs) / n, "soNot": sonot}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--export", required=True)
    ap.add_argument("--tune", required=True, help="Tên bản ghi dùng để CHỌN cấu hình, cách nhau bằng dấu phẩy")
    ap.add_argument("--test", required=True, help="Tên bản ghi dùng để BÁO kết quả")
    ap.add_argument("--base-url", default="http://localhost:3000")
    ap.add_argument("--seconds", type=int, default=32)
    args = ap.parse_args()

    export = Path(args.export)
    tune = args.tune.split(",")
    test = args.test.split(",")

    print(f"Dò trên {tune}, báo trên {test}\n")
    ket_qua = []
    for i, cfg in enumerate(CONFIGS):
        kq = chay(export, tune, cfg, args.base_url, args.seconds, f"tune{i}")
        ket_qua.append((cfg, kq))
        print(f"  [{i}] {ten_cau_hinh(cfg):58} P {kq['P']:.2f} R {kq['R']:.2f} F {kq['F']:.3f} ({kq['soNot']} nốt nhận)")

    best_cfg, best_kq = max(ket_qua, key=lambda x: x[1]["F"])
    print(f"\nChọn trên tune: {ten_cau_hinh(best_cfg)} (F {best_kq['F']:.3f})\n")

    mac_dinh = chay(export, test, {}, args.base_url, args.seconds, "test-default")
    chon = chay(export, test, best_cfg, args.base_url, args.seconds, "test-best") if best_cfg else mac_dinh
    print(f"TEST, cấu hình mặc định:   P {mac_dinh['P']:.2f} R {mac_dinh['R']:.2f} F {mac_dinh['F']:.3f} ({mac_dinh['soNot']} nốt nhận)")
    print(f"TEST, cấu hình đã chọn:    P {chon['P']:.2f} R {chon['R']:.2f} F {chon['F']:.3f} ({chon['soNot']} nốt nhận)")
    print(f"\nCấu hình đã chọn: {json.dumps(best_cfg, ensure_ascii=False)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

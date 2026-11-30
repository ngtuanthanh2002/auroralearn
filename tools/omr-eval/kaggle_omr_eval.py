"""Kaggle: chạy oemer (đọc ảnh sheet -> MusicXML) trên bộ ảnh đo, ghi thời gian từng ảnh.

Dữ liệu: dataset `pianoai-omr-eval-data` (clean/*.png, photo/*.jpg do make_dataset.py + render_png.js + distort.py tạo).
Đáp án KHÔNG đưa lên Kaggle; chấm điểm chạy ở máy dev bằng score.py.
Kết quả: /kaggle/working/out/<variant>/<ten>/*.musicxml và /kaggle/working/results.json (ghi lại sau từng ảnh).
"""

import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

WORK = Path("/kaggle/working")
OUT = WORK / "out"
OUT.mkdir(parents=True, exist_ok=True)
RESULTS = WORK / "results.json"


def log(msg: str) -> None:
    print(msg, flush=True)


# Lần đo 1 (2026-09-19): onnxruntime 1.30.0 có sẵn trên Kaggle từ chối model của oemer ("ConvTranspose ...
# Attribute pads must not contain negative values") trên CẢ 48 ảnh -> thử lần lượt các bản cũ hơn trên 1 ảnh,
# chọn bản chạy được và nhanh nhất rồi mới đo cả bộ. Danh sách chỉ gồm bản có wheel cp312 manylinux x86_64 trên PyPI.
CANDIDATES = [
    "onnxruntime-gpu==1.22.0", "onnxruntime-gpu==1.20.2", "onnxruntime-gpu==1.19.2", "onnxruntime-gpu==1.18.1",
    "onnxruntime-gpu==1.17.1", "onnxruntime==1.22.0", "onnxruntime==1.19.2", "onnxruntime==1.17.3",
]


# Lần đo 2 (2026-09-19): chỉ bản này chạy oemer trên GPU (trung vị 107 s/trang); 1.20-1.30 chạy CPU khoảng 400 s,
# 1.17-1.18 lỗi import.
CHOSEN_ORT = "onnxruntime-gpu==1.19.2"


def pip(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, "-m", "pip", *args], capture_output=True, text=True)


def use_ort(spec: str) -> bool:
    pip("uninstall", "-y", "onnxruntime", "onnxruntime-gpu")
    return pip("install", "-q", "--no-deps", spec).returncode == 0


def run_oemer(img: Path, dest: Path, extra: list[str]) -> tuple[bool, float, str]:
    t = time.time()
    p = subprocess.run(["oemer", str(img), "-o", str(dest), *extra], capture_output=True, text=True, timeout=1800)
    ok = p.returncode == 0 and any(dest.glob("*.musicxml"))
    return ok, round(time.time() - t, 1), (p.stderr or p.stdout)[-800:]


def main() -> None:
    t0 = time.time()
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "oemer==0.1.8"], check=True)
    log(f"cài oemer: {time.time() - t0:.1f}s")
    info = {"installSec": round(time.time() - t0, 1), "probe": []}

    # Lần đo 3: dataset chỉ có thư mục padded/ (trang sạch thêm lề trắng) -> dùng thẳng bản onnxruntime đã chọn ở lần 2
    # (Kaggle bung padded.zip không giữ tên thư mục -> không có thư mục clean thì lấy mọi .png trong dataset)
    roots = [p for p in Path("/kaggle/input").rglob("clean") if p.is_dir()]
    if not roots:
        images = sorted(Path("/kaggle/input").rglob("*.png"))
        if not images:
            raise SystemExit("không thấy ảnh nào trong /kaggle/input")
        candidates = [CHOSEN_ORT]
    else:
        base = roots[0].parent
        images = sorted((base / "clean").glob("*.png")) + sorted((base / "photo").glob("*.jpg"))
        candidates = CANDIDATES
    log(f"{len(images)} ảnh")

    # Thử từng bản onnxruntime trên ảnh đầu (chạy 2 lần: lần đầu có tải model, lần 2 là thời gian thật)
    best = None
    for spec in candidates:
        if len(candidates) == 1:
            best = (spec, 0.0)
            break
        if not use_ort(spec):
            info["probe"].append({"spec": spec, "installed": False})
            continue
        probe_dir = WORK / "probe" / spec.replace("==", "-")
        runs = []
        for _ in range(2):
            shutil.rmtree(probe_dir, ignore_errors=True)
            probe_dir.mkdir(parents=True)
            runs.append(run_oemer(images[0], probe_dir, []))
        row = {"spec": spec, "installed": True, "ok": runs[-1][0], "sec": [r[1] for r in runs], "err": None if runs[-1][0] else runs[-1][2][-300:]}
        info["probe"].append(row)
        log(json.dumps(row, ensure_ascii=False))
        if row["ok"] and (best is None or runs[-1][1] < best[1]):
            best = (spec, runs[-1][1])
    RESULTS.write_text(json.dumps({"info": info, "items": []}, ensure_ascii=False, indent=1))
    if best is None:
        log("không bản onnxruntime nào chạy được oemer")
        return
    use_ort(best[0])
    info["chosen"] = best[0]
    import onnxruntime as ort  # noqa: E402 - sau khi cài bản đã chọn

    info["providers"] = ort.get_available_providers()
    log(json.dumps(info, ensure_ascii=False))

    results = {"info": info, "items": []}
    for img in images:
        variant = img.parent.name
        dest = OUT / variant / img.stem
        dest.mkdir(parents=True, exist_ok=True)
        item = {"variant": variant, "name": img.stem}
        for attempt, extra in enumerate(([], ["--without-deskew"])):
            ok, sec, err = run_oemer(img, dest, extra)
            item[f"try{attempt}Sec"] = sec
            if ok:
                item.update(ok=True, flags=extra)
                break
            item.update(ok=False, stderr=err)
        results["items"].append(item)
        RESULTS.write_text(json.dumps(results, ensure_ascii=False, indent=1))
        log(f"{variant}/{img.stem}: ok={item['ok']} {item.get('try0Sec')}s")
    # Ảnh phân tích (.png) oemer ghi kèm khá nặng: chỉ giữ MusicXML
    shutil.rmtree(WORK / "probe", ignore_errors=True)
    for f in OUT.rglob("*.png"):
        f.unlink()
    log(f"xong sau {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()

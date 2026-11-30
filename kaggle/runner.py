"""PianoAI | entry point cho Kaggle kernel (code_file trong kernel-metadata.json).

Luồng:
  1. Duyệt đệ quy /kaggle/input tìm job.json (không giả định đường dẫn mount cố định).
  2. Duyệt tìm source analyzer (thư mục chứa pianoai_analyzer/__init__.py); nếu dataset được upload
     dạng nén (--dir-mode zip/tar) mà Kaggle không tự giải nén thì giải nén vào /kaggle/working.
  3. Copy source sang /kaggle/working (input là read-only), cài dependency bằng pip (cần enable_internet):
       - ghim torch/torchaudio/torchvision đang có trong image bằng constraints để pip không thay torch;
       - pip install -r requirements-kaggle.txt;
       - pip install --no-deps basic-pitch==0.4.0 (bản đầy đủ đòi tensorflow<2.15.1);
       - pip install --no-deps <source analyzer>.
  4. Chạy pianoai_analyzer.audio.run.analyze_audio → /kaggle/working/output/.
  5. LUÔN ghi status.json {"ok", "jobId", "error", "timings"} kể cả khi lỗi.
Kernel luôn thoát mã 0 để output (status.json) tải về được; server đọc status.json để biết thành/bại.

HỢP ĐỒNG job.json (server tạo):
  {"jobId": str, "kind": "audio"|"omr", "title": str, "artist": str|null, "inputFile": "input.mp3", "options": {...}}
  File đầu vào nằm cùng thư mục với job.json. Thiếu "kind" = "audio" (job tạo trước khi có đọc ảnh sheet).

Job "omr" (đọc ảnh sheet): "pages": ["page-01.png", "page-02.jpg", ...] là các file ảnh nằm cạnh job.json (server
KHÔNG gửi file zip vì Kaggle tự giải nén .zip trong dataset, đã gặp 2026-09-19). Runner KHÔNG cần source analyzer:
cài oemer, đọc từng trang thành output/pages/page-NN.musicxml; server tự ghép các trang và dựng bài.
status.json có thêm "pages": [{"page", "ok", "sec", "error"}]; ok = đọc được ít nhất một trang.
"""

from __future__ import annotations

import importlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
import time
import traceback
import zipfile
from importlib import metadata
from pathlib import Path

INPUT_ROOT = Path(os.environ.get("PIANOAI_INPUT_ROOT", "/kaggle/input"))
WORKING = Path(os.environ.get("PIANOAI_WORKING", "/kaggle/working"))
OUTPUT_DIR = WORKING / "output"
SRC_COPY = WORKING / "analyzer_src"
EXTRACT_DIR = WORKING / "_extracted"

BASIC_PITCH_PIN = "basic-pitch==0.4.0"
PRESERVE_PREINSTALLED = ("torch", "torchaudio", "torchvision")
# Dự phòng khi không tìm thấy requirements-kaggle.txt trong dataset code (giữ đồng bộ với file đó).
FALLBACK_REQUIREMENTS = [
    "pydantic>=2.7", "scipy>=1.11", "pretty_midi==0.2.11.post0", "music21==10.5.0",
    "demucs==4.1.0", "beat-this==1.1.0", "torchcrepe==0.0.24", "onnxruntime==1.30.0", "librosa==1.0.0",
    "soundfile>=0.12.1", "soxr>=1.0.0", "resampy>=0.2.2,<0.4.3", "scikit-learn", "mir_eval==0.8.2",
    "typing-extensions",
]
# oemer 0.1.8 (MIT). onnxruntime 1.30.0 có sẵn trên Kaggle KHÔNG chạy được model của oemer (đo 2026-09-19: lỗi
# "ConvTranspose ... pads must not contain negative values" trên cả 48 ảnh). Dò lại bằng tools/omr-eval: chỉ
# onnxruntime-gpu 1.19.2 chạy nhanh (trung vị 107 s/trang trên T4); 1.20-1.30 chậm ngang bản chỉ CPU (khoảng 400 s,
# nhiều khả năng không dùng được GPU trên Kaggle); 1.17-1.18 lỗi import.
OEMER_PIN = "oemer==0.1.8"
OMR_ORT_PIN = "onnxruntime-gpu==1.19.2"
OMR_PAGE_TIMEOUT_SEC = 900
# Tổng thời gian cho cả phần đọc ảnh (mọi trang, mọi lần thử), tính từ lúc runner bắt đầu. Mỗi trang thử tối đa 2 lần
# x 900 giây, 10 trang là 18.000 giây trong khi máy chủ hủy job sau 7.200 giây và bỏ luôn các trang đã đọc xong.
# Máy chủ gửi `options.budgetSec` trong job.json; thiếu thì dùng giá trị này.
OMR_DEFAULT_BUDGET_SEC = 5400
# Còn ít hơn chừng này giây thì không bắt đầu thêm lần chạy oemer nào (trung vị 107 giây/trang trên T4).
OMR_MIN_ATTEMPT_SEC = 120
RUNNER_STARTED = time.monotonic()
OMR_PAD_RATIO = 0.06
IGNORE = shutil.ignore_patterns(".venv", "__pycache__", "*.pyc", ".pytest_cache", "*.egg-info", "build", "dist", "tests")


def log(msg: str) -> None:
    print(f"[runner {time.strftime('%H:%M:%S')}] {msg}", flush=True)


# ---------------------------------------------------------------- tìm input
def find_job_json(root: Path) -> Path:
    found: list[Path] = []
    for dirpath, _dirs, files in os.walk(root, followlinks=True):
        if "job.json" in files:
            found.append(Path(dirpath) / "job.json")
    if not found:
        raise FileNotFoundError(f"Không tìm thấy job.json trong {root}")
    found.sort()
    if len(found) > 1:
        log(f"CẢNH BÁO: có {len(found)} job.json, dùng {found[0]}")
    return found[0]


def _search_source(root: Path) -> Path | None:
    for dirpath, dirs, _files in os.walk(root, followlinks=True):
        if "pianoai_analyzer" in dirs and (Path(dirpath) / "pianoai_analyzer" / "__init__.py").is_file():
            return Path(dirpath)
        dirs[:] = [d for d in dirs if d not in (".venv", "__pycache__", "node_modules")]
    return None


def find_analyzer_source(root: Path) -> Path:
    src = _search_source(root)
    if src is not None:
        return src
    # Dataset upload bằng --dir-mode zip/tar có thể còn ở dạng file nén [CẦN VERIFY Kaggle có tự giải nén không]
    for dirpath, _dirs, files in os.walk(root, followlinks=True):
        for name in files:
            p = Path(dirpath) / name
            target = EXTRACT_DIR / p.name.replace(".", "_")
            try:
                if name.endswith(".zip"):
                    with zipfile.ZipFile(p) as zf:
                        if any("pianoai_analyzer/" in n for n in zf.namelist()):
                            zf.extractall(target)
                elif name.endswith((".tar", ".tar.gz", ".tgz")):
                    with tarfile.open(p) as tf:
                        if any("pianoai_analyzer/" in n for n in tf.getnames()):
                            tf.extractall(target)
            except (zipfile.BadZipFile, tarfile.TarError) as exc:
                log(f"Bỏ qua file nén lỗi {p}: {exc}")
    if EXTRACT_DIR.exists():
        src = _search_source(EXTRACT_DIR)
        if src is not None:
            return src
    raise FileNotFoundError(f"Không tìm thấy source pianoai_analyzer trong {root} (kể cả file nén)")


def find_file(root: Path, name: str) -> Path | None:
    for dirpath, _dirs, files in os.walk(root, followlinks=True):
        if name in files:
            return Path(dirpath) / name
    return None


# ---------------------------------------------------------------- cài đặt
def pip_install(*args: str) -> None:
    cmd = [sys.executable, "-m", "pip", "install", "--no-input", "--progress-bar", "off", *args]
    log("$ " + " ".join(cmd))
    subprocess.run(cmd, check=True)


def install_dependencies(src_dir: Path, search_roots: list[Path]) -> None:
    constraints = WORKING / "constraints.txt"
    pins = []
    for pkg in PRESERVE_PREINSTALLED:
        try:
            pins.append(f"{pkg}=={metadata.version(pkg)}")
        except metadata.PackageNotFoundError:
            pass
    constraints.write_text("\n".join(pins) + "\n", encoding="utf-8")
    log(f"Ghim gói có sẵn: {pins}")

    req = None
    for r in search_roots:
        req = find_file(r, "requirements-kaggle.txt")
        if req:
            break
    if req:
        pip_install("-c", str(constraints), "-r", str(req))
    else:
        log("Không thấy requirements-kaggle.txt - dùng danh sách dự phòng trong runner.py")
        pip_install("-c", str(constraints), *FALLBACK_REQUIREMENTS)
    pip_install("--no-deps", BASIC_PITCH_PIN)
    pip_install("--no-deps", str(src_dir))


# ---------------------------------------------------------------- đọc ảnh sheet
def locate_omr_pages(job: dict, job_dir: Path) -> list[tuple[int, Path]]:
    """(số trang, đường dẫn) theo đúng thứ tự trong job.json; file không nằm cạnh job.json thì tìm theo tên."""
    names = job.get("pages")
    if not isinstance(names, list) or not names:
        raise ValueError("job.json thiếu danh sách 'pages'")
    out = []
    for i, name in enumerate(names, start=1):
        path = job_dir / name
        if not path.is_file():
            path = find_file(INPUT_ROOT, Path(name).name) or path
        if not path.is_file():
            raise FileNotFoundError(f"Không thấy ảnh trang {i}: {name}")
        out.append((i, path))
    return out


def run_omr(pages: list[tuple[int, Path]], status: dict, budget_sec: float = OMR_DEFAULT_BUDGET_SEC) -> None:
    t = time.perf_counter()
    pip_install(OEMER_PIN)
    subprocess.run([sys.executable, "-m", "pip", "uninstall", "-y", "onnxruntime", "onnxruntime-gpu"], check=False)
    pip_install("--no-deps", OMR_ORT_PIN)
    status["timings"]["install"] = round(time.perf_counter() - t, 3)

    from PIL import Image, ImageOps  # có sẵn trên Kaggle, oemer cũng phụ thuộc pillow

    pages_in = WORKING / "omr_in"
    pages_out = OUTPUT_DIR / "pages"
    shutil.rmtree(pages_in, ignore_errors=True)
    pages_in.mkdir(parents=True)
    pages_out.mkdir(parents=True, exist_ok=True)

    results = []
    status["pages"] = results
    for n, src in pages:
        # Chuẩn hóa mọi định dạng (webp, ảnh có kênh alpha) về PNG RGB, thêm lề trắng 6% cạnh dài mỗi bên: ảnh cắt
        # sát khuông (chụp màn hình) bị oemer đọc lệch cao độ; đo 2026-09-19 trên 6+6 trang, lề trắng nâng measure-F
        # giai điệu 0.513 -> 0.680, piano 0.620 -> 0.681 (tools/omr-eval, docs/19.09.26.md mục 9.6).
        png = pages_in / f"p{n:02d}.png"
        img = Image.open(src).convert("RGB")
        pad = int(OMR_PAD_RATIO * max(img.size))
        ImageOps.expand(img, border=pad, fill="white").save(png)
        row = {"page": n, "ok": False, "sec": None, "error": None}
        t = time.perf_counter()
        for extra in ([], ["--without-deskew"]):
            remaining = budget_sec - (time.monotonic() - RUNNER_STARTED)
            if remaining < OMR_MIN_ATTEMPT_SEC:
                row["error"] = row["error"] or "hết thời gian cho phép của job, trang này chưa được đọc"
                break
            timeout = min(OMR_PAGE_TIMEOUT_SEC, remaining)
            dest = WORKING / "omr_out" / f"p{n:02d}"
            shutil.rmtree(dest, ignore_errors=True)
            dest.mkdir(parents=True)
            try:
                cp = subprocess.run(["oemer", str(png), "-o", str(dest), *extra], capture_output=True, text=True,
                                    timeout=timeout)
            except subprocess.TimeoutExpired:
                row["error"] = f"quá {int(timeout)} giây"
                continue
            xmls = sorted(dest.glob("*.musicxml"))
            if cp.returncode == 0 and xmls:
                shutil.copyfile(xmls[0], pages_out / f"page-{n:02d}.musicxml")
                row.update(ok=True, error=None, deskew=not extra)
                break
            row["error"] = _short(cp.stderr or cp.stdout)
        row["sec"] = round(time.perf_counter() - t, 3)
        results.append(row)
        log(f"Trang {n}: ok={row['ok']} {row['sec']}s {row['error'] or ''}")
    if not any(r["ok"] for r in results):
        raise RuntimeError("Không đọc được trang nào: " + "; ".join(f"trang {r['page']}: {r['error']}" for r in results))


def _short(text: str, n: int = 300) -> str:
    lines = [ln for ln in (text or "").strip().splitlines() if ln.strip()]
    return (lines[-1] if lines else "")[-n:]


# ---------------------------------------------------------------- dọn dẹp
def clean_working() -> None:
    """Kaggle lưu TOÀN BỘ /kaggle/working làm output của phiên bản kernel, và output đó nằm lại trong lịch sử kernel.

    Trước 2026-10-05 thư mục này còn ảnh sheet người dùng (omr_in), stem âm thanh khi phân tích lỗi (output/_work), mã
    analyzer và bản giải nén (kiểm trên output tải về). Chỉ giữ kết quả nốt nhạc + status/log trong output/.
    """
    if not WORKING.is_dir():
        return
    for p in WORKING.iterdir():
        if p == OUTPUT_DIR:
            continue
        try:
            shutil.rmtree(p) if p.is_dir() and not p.is_symlink() else p.unlink()
        except OSError as e:
            log(f"Không xóa được {p}: {e}")
    shutil.rmtree(OUTPUT_DIR / "_work", ignore_errors=True)


# ---------------------------------------------------------------- main
def main() -> int:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    status: dict = {"ok": False, "jobId": None, "error": None, "timings": {}}
    t0 = time.perf_counter()
    try:
        t = time.perf_counter()
        job_path = find_job_json(INPUT_ROOT)
        job = json.loads(job_path.read_text(encoding="utf-8"))
        status["jobId"] = job.get("jobId")
        for field, typ in (("jobId", str), ("title", str), ("inputFile", str)):
            if not isinstance(job.get(field), typ):
                raise ValueError(f"job.json thiếu/sai kiểu field '{field}'")
        if job.get("kind") == "omr":
            pages = locate_omr_pages(job, job_path.parent)
            status["timings"]["locate"] = round(time.perf_counter() - t, 3)
            log(f"Job đọc ảnh sheet {job['jobId']}: {len(pages)} trang")
            budget = (job.get("options") or {}).get("budgetSec")
            run_omr(pages, status, float(budget) if isinstance(budget, (int, float)) and budget > 0 else OMR_DEFAULT_BUDGET_SEC)
            status["ok"] = True
            return 0
        audio_path = job_path.parent / job["inputFile"]
        if not audio_path.is_file():
            alt = find_file(INPUT_ROOT, Path(job["inputFile"]).name)
            if alt is None:
                raise FileNotFoundError(f"Không thấy file audio {audio_path}")
            log(f"CẢNH BÁO: audio không nằm cạnh job.json, dùng {alt}")
            audio_path = alt
        log(f"Job {job['jobId']}: {audio_path}")

        src = find_analyzer_source(INPUT_ROOT)
        if SRC_COPY.exists():
            shutil.rmtree(SRC_COPY)
        shutil.copytree(src, SRC_COPY, ignore=IGNORE)
        log(f"Source analyzer: {src} → {SRC_COPY}")
        status["timings"]["locate"] = round(time.perf_counter() - t, 3)

        t = time.perf_counter()
        install_dependencies(SRC_COPY, [INPUT_ROOT, EXTRACT_DIR])
        status["timings"]["install"] = round(time.perf_counter() - t, 3)

        importlib.invalidate_caches()
        if str(SRC_COPY) not in sys.path:
            sys.path.insert(0, str(SRC_COPY))
        import torch  # noqa: WPS433 - chỉ import sau khi cài

        options = job.get("options") or {}
        device = options.get("device", "cuda")
        if device == "cuda" and not torch.cuda.is_available():
            log("CẢNH BÁO: không có CUDA - chạy CPU (rất chậm). Kiểm tra enable_gpu/machine_shape.")
            device = "cpu"
        log(f"torch {torch.__version__}, device={device}, "
            f"gpu={torch.cuda.get_device_name(0) if torch.cuda.is_available() else None}")

        from pianoai_analyzer.audio.run import analyze_audio

        result = analyze_audio(audio_path, OUTPUT_DIR, title=job["title"], artist=job.get("artist"),
                               device=device, song_id=job["jobId"])
        status["timings"].update({f"analyze.{k}": v for k, v in result["timings"].items()})
        status["ok"] = True
    except BaseException as exc:  # noqa: BLE001 - luôn ghi status.json
        status["error"] = f"{type(exc).__name__}: {exc}"
        tb = traceback.format_exc()
        (OUTPUT_DIR / "error.txt").write_text(tb, encoding="utf-8")
        log("LỖI:\n" + tb)
    finally:
        clean_working()
        status["timings"]["total"] = round(time.perf_counter() - t0, 3)
        (OUTPUT_DIR / "status.json").write_text(json.dumps(status, ensure_ascii=False, indent=2), encoding="utf-8")
        log(f"status.json: ok={status['ok']} error={status['error']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""PianoAI | kernel Kaggle đo analyzer trên đoạn audio MAESTRO có MIDI chuẩn (chỉ đo nội bộ, CC BY-NC-SA 4.0).

KHÔNG chạy trực tiếp: `transcription_eval.py prepare` điền SELECTION và sinh kernel-metadata.json.
Dataset gắn vào kernel: code analyzer (`pianoai-analyzer-code`, có runner.py) + `alonhaviv/the-maestro-dataset-v3-0-0`.

Mỗi bản ghi: cắt SEGMENT_SEC giây đầu → `analyze_audio` (pipeline sản phẩm, bắt nốt thô trước lượng tử hóa bằng cách
bọc `build_song_from_notes`) → thêm mốc so sánh basic-pitch trên audio gốc (không Demucs).
Ghi /kaggle/working/eval/<id>/{song.json, analysis_log.json, raw_notes.json, mix_notes.json} + results.json.
Chấm điểm ở máy dev: `transcription_eval.py score` (mir_eval, MIDI chuẩn).
"""

from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import sys
import time
import traceback
from pathlib import Path

SEGMENT_SEC = 60.0
SELECTION: list[dict] = []  # điền bởi transcription_eval.py prepare

INPUT_ROOT = Path("/kaggle/input")
WORKING = Path("/kaggle/working")
EVAL_DIR = WORKING / "eval"


def log(msg: str) -> None:
    print(f"[eval {time.strftime('%H:%M:%S')}] {msg}", flush=True)


def load_runner():
    for dirpath, _dirs, files in os.walk(INPUT_ROOT, followlinks=True):
        if "runner.py" in files:
            spec = importlib.util.spec_from_file_location("pianoai_runner", Path(dirpath) / "runner.py")
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)  # type: ignore[union-attr]
            return mod
    raise FileNotFoundError("Không thấy runner.py trong dataset code")


def index_files(names: set[str]) -> dict[str, Path]:
    found: dict[str, Path] = {}
    for dirpath, _dirs, files in os.walk(INPUT_ROOT, followlinks=True):
        for f in files:
            if f in names and f not in found:
                found[f] = Path(dirpath) / f
    return found


def notes_json(notes) -> list[list]:
    return [[n.midi, round(n.start, 5), round(n.duration, 5), round(n.velocity, 4), n.track] for n in notes]


def main() -> int:
    EVAL_DIR.mkdir(parents=True, exist_ok=True)
    runner = load_runner()
    src = runner.find_analyzer_source(INPUT_ROOT)
    import shutil

    if runner.SRC_COPY.exists():
        shutil.rmtree(runner.SRC_COPY)
    shutil.copytree(src, runner.SRC_COPY, ignore=runner.IGNORE)
    t = time.perf_counter()
    runner.install_dependencies(runner.SRC_COPY, [INPUT_ROOT])
    log(f"cài thư viện {time.perf_counter() - t:.1f} s")
    sys.path.insert(0, str(runner.SRC_COPY))
    import torch

    device = "cuda" if torch.cuda.is_available() else "cpu"
    log(f"torch {torch.__version__} device={device}")

    import pianoai_analyzer.audio.run as R
    from pianoai_analyzer.audio.transcribe import transcribe_basic_pitch

    captured: dict = {}
    original_build = R.build_song_from_notes

    def capture_build(notes, **kwargs):
        captured["notes"] = list(notes)
        return original_build(notes, **kwargs)

    R.build_song_from_notes = capture_build

    paths = index_files({Path(s["audio"]).name for s in SELECTION})
    results = []
    for item in SELECTION:
        rid = item["id"]
        out = EVAL_DIR / rid
        out.mkdir(parents=True, exist_ok=True)
        entry = {"id": rid, "ok": False}
        try:
            wav = paths.get(Path(item["audio"]).name)
            if wav is None:
                raise FileNotFoundError(item["audio"])
            seg = WORKING / f"seg_{rid}.wav"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(wav), "-t", str(SEGMENT_SEC), str(seg)], check=True)
            captured.clear()
            t0 = time.perf_counter()
            info = R.analyze_audio(seg, out, title=rid, device=device, song_id=rid)
            entry["analyzeSec"] = round(time.perf_counter() - t0, 2)
            (out / "raw_notes.json").write_text(json.dumps(notes_json(captured.get("notes", []))), encoding="utf-8")
            t0 = time.perf_counter()
            mix = transcribe_basic_pitch(seg, track=None)
            entry["mixBaselineSec"] = round(time.perf_counter() - t0, 2)
            (out / "mix_notes.json").write_text(json.dumps(notes_json(mix)), encoding="utf-8")
            entry["timings"] = info["timings"]
            entry["ok"] = True
            seg.unlink(missing_ok=True)
        except BaseException as exc:  # noqa: BLE001 - ghi lỗi từng bài, chạy tiếp
            entry["error"] = f"{type(exc).__name__}: {exc}"
            log(traceback.format_exc())
        results.append(entry)
        log(f"{rid}: ok={entry['ok']} {entry.get('analyzeSec')}")
        (EVAL_DIR / "results.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""kaggle/runner.py dọn /kaggle/working: Kaggle lưu cả thư mục đó làm output của phiên bản kernel."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

RUNNER = Path(__file__).resolve().parents[2] / "kaggle" / "runner.py"


def _load(monkeypatch, working: Path):
    monkeypatch.setenv("PIANOAI_WORKING", str(working))
    spec = importlib.util.spec_from_file_location("pianoai_runner_under_test", RUNNER)
    mod = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, spec.name, mod)
    spec.loader.exec_module(mod)
    return mod


def test_chi_giu_ket_qua_trong_output(monkeypatch, tmp_path):
    working = tmp_path / "working"
    runner = _load(monkeypatch, working)
    out = working / "output"
    (out / "_work" / "stems").mkdir(parents=True)
    (out / "_work" / "stems" / "vocals.wav").write_bytes(b"x")
    (out / "pages").mkdir()
    (out / "pages" / "page-01.musicxml").write_text("<x/>")
    (out / "song.json").write_text("{}")
    (working / "omr_in").mkdir()
    (working / "omr_in" / "p01.png").write_bytes(b"anh nguoi dung")
    (working / "analyzer_src").mkdir()
    (working / "constraints.txt").write_text("x")

    runner.clean_working()

    assert sorted(p.name for p in working.iterdir()) == ["output"]
    assert sorted(p.name for p in out.iterdir()) == ["pages", "song.json"]
    assert (out / "pages" / "page-01.musicxml").is_file()


def test_main_loi_van_don_va_van_ghi_status(monkeypatch, tmp_path):
    working = tmp_path / "working"
    runner = _load(monkeypatch, working)
    monkeypatch.setattr(runner, "INPUT_ROOT", tmp_path / "input-trong")
    (working / "omr_in").mkdir(parents=True)
    (working / "omr_in" / "p01.png").write_bytes(b"x")
    assert runner.main() == 0
    assert sorted(p.name for p in working.iterdir()) == ["output"]
    assert (working / "output" / "status.json").is_file()

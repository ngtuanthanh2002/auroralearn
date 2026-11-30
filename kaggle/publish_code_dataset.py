"""Đóng gói analyzer/ thành thư mục dataset Kaggle - CHỈ IN lệnh kaggle, KHÔNG tự chạy.

Kết quả: kaggle/.build/code/
  analyzer/              (pyproject.toml, README.md, pianoai_analyzer/ - bỏ .venv, cache, tests)
  requirements-kaggle.txt
  dataset-metadata.json

Cú pháp & format đã đối chiếu docs kaggle-cli (github.com/Kaggle/kaggle-cli/docs/datasets.md,
datasets_metadata.md) ngày 2026-09-13:
  kaggle datasets create -p <folder> [-r {skip,zip,tar}] [-u]   (mặc định -r skip: BỎ QUA thư mục con!)
  kaggle datasets version -p <folder> -m "<ghi chú>" [-r {skip,zip,tar}]
  dataset-metadata.json: title (6–50 ký tự), id "username/slug" (slug 3–50 ký tự), licenses (đúng 1 phần tử).
Vì có thư mục con nên PHẢI dùng `-r zip` (hoặc tar). runner.py xử lý cả trường hợp Kaggle giải nén
hoặc giữ nguyên file .zip.

Dùng: python kaggle/publish_code_dataset.py --owner <kaggle_username> [--slug pianoai-analyzer-code]
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ANALYZER = ROOT / "analyzer"
KAGGLE_DIR = ROOT / "kaggle"
BUILD = KAGGLE_DIR / ".build" / "code"
IGNORE = shutil.ignore_patterns(
    ".venv", "__pycache__", "*.pyc", ".pytest_cache", "tests", "*.egg-info", "build", "dist", ".mypy_cache", ".ruff_cache"
)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--owner", default="<KAGGLE_USERNAME>", help="Username Kaggle (chủ dataset)")
    ap.add_argument("--slug", default="pianoai-analyzer-code")
    ap.add_argument("--title", default="PianoAI Analyzer Code")
    ap.add_argument("--message", default="Cập nhật analyzer", help="Ghi chú phiên bản cho `datasets version`")
    args = ap.parse_args(argv)

    if not (6 <= len(args.title) <= 50):
        ap.error("title phải dài 6–50 ký tự (theo datasets_metadata.md)")
    if not (3 <= len(args.slug) <= 50) or not re.fullmatch(r"[a-z0-9][a-z0-9-]*[a-z0-9]", args.slug):
        ap.error("slug nên gồm chữ thường, số, gạch ngang, dài 3–50 ký tự")

    if BUILD.exists():
        shutil.rmtree(BUILD)
    BUILD.mkdir(parents=True)
    shutil.copytree(ANALYZER, BUILD / "analyzer", ignore=IGNORE)
    # Đặt ở CẤP GỐC: kaggle-cli (--dir-mode zip) nén từng thư mục con thành <tên>.zip bằng
    # shutil.make_archive (đã đọc source kaggle_api_extended.py, lớp DirectoryArchive) - file cấp gốc
    # được upload nguyên dạng nên runner.py chắc chắn tìm thấy.
    shutil.copy2(KAGGLE_DIR / "requirements-kaggle.txt", BUILD / "requirements-kaggle.txt")
    # runner.py kèm theo để notebook chạy tay (kaggle/pianoai_manual_run.ipynb) tìm thấy trong /kaggle/input.
    shutil.copy2(KAGGLE_DIR / "runner.py", BUILD / "runner.py")

    meta = {
        "title": args.title,
        "id": f"{args.owner}/{args.slug}",
        # "other" có trong danh sách license hợp lệ của datasets_metadata.md; code nội bộ, dataset để private.
        "licenses": [{"name": "other"}],
    }
    (BUILD / "dataset-metadata.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")

    n_files = sum(1 for p in BUILD.rglob("*") if p.is_file())
    print(f"Đã đóng gói {n_files} file vào: {BUILD}")
    # Bản zip để upload bằng giao diện web Kaggle (chạy tay với kaggle/pianoai_manual_run.ipynb).
    zip_path = shutil.make_archive(str(BUILD.parent / "pianoai-kaggle-code"), "zip", root_dir=BUILD)
    print(f"Bản zip cho upload web: {zip_path}")
    if args.owner.startswith("<"):
        print("CHÚ Ý: chưa truyền --owner; sửa 'id' trong dataset-metadata.json trước khi chạy lệnh.")
    print("\nLần đầu (tạo dataset private):")
    print(f'  kaggle datasets create -p "{BUILD}" --dir-mode zip')
    print("\nCác lần sau (tạo phiên bản mới):")
    print(f'  kaggle datasets version -p "{BUILD}" -m "{args.message}" --dir-mode zip')
    print("\n(Script này KHÔNG tự chạy lệnh kaggle.)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

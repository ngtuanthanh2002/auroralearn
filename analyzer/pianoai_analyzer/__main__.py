"""CLI: python -m pianoai_analyzer analyze <input_audio> --out <dir> [--title ...] [--device cuda|cpu]

Lệnh `analyze` cần extra `[audio]` (chạy trên Kaggle). Thư viện nặng chỉ được import khi gọi lệnh.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pianoai_analyzer", description="PianoAI analyzer")
    sub = ap.add_subparsers(dest="command", required=True)

    a = sub.add_parser("analyze", help="Phân tích file audio → song.json / song.mid / song.musicxml")
    a.add_argument("input_audio")
    a.add_argument("--out", required=True, help="Thư mục kết quả")
    a.add_argument("--title", help="Tên bài (mặc định: tên file)")
    a.add_argument("--artist")
    a.add_argument("--song-id")
    a.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    a.add_argument("--keep-intermediate", action="store_true", help="Giữ file WAV trung gian (stems)")

    args = ap.parse_args(argv)
    if args.command == "analyze":
        from .audio.run import analyze_audio  # import muộn: kéo theo torch/demucs...

        log = analyze_audio(
            args.input_audio,
            args.out,
            title=args.title or Path(args.input_audio).stem,
            artist=args.artist,
            device=args.device,
            song_id=args.song_id,
            keep_intermediate=args.keep_intermediate,
        )
        print(json.dumps({"timings": log["timings"], "warnings": log["warnings"]}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())

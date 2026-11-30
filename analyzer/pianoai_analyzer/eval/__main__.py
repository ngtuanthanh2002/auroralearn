"""CLI đánh giá: python -m pianoai_analyzer.eval --pred song.json [--ref-midi gt.mid] [--ref-lab gt.lab] [--ref-beats beats.txt]"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .metrics import evaluate_song


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pianoai_analyzer.eval", description="Đánh giá song.json bằng mir_eval")
    ap.add_argument("--pred", required=True, help="song.json dự đoán")
    ap.add_argument("--ref-midi", help="MIDI ground-truth (đã căn thời gian khớp với audio)")
    ap.add_argument("--ref-melody-track", help="Tên hoặc chỉ số instrument chứa giai điệu trong MIDI ground-truth")
    ap.add_argument("--ref-lab", help="File hợp âm .lab (start end label, cú pháp Harte)")
    ap.add_argument("--ref-beats", help="File beat text (mỗi dòng một thời điểm giây)")
    ap.add_argument("--out", help="Ghi kết quả JSON ra file")
    args = ap.parse_args(argv)

    track: str | int | None = args.ref_melody_track
    if isinstance(track, str) and track.isdigit():
        track = int(track)
    result = evaluate_song(args.pred, ref_midi=args.ref_midi, ref_melody_track=track, ref_lab=args.ref_lab, ref_beats=args.ref_beats)
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())

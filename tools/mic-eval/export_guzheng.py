"""Xuất audio + nhãn nốt từ bộ Guzheng_Tech99 để đo đường nhận nốt qua micro.

Bộ dữ liệu: ccmusic-database/Guzheng_Tech99 trên Hugging Face, giấy phép **CC BY-NC-ND 4.0**.
CHỈ DÙNG NỘI BỘ ĐỂ ĐO: không phát hành lại, không đưa vào sản phẩm, không commit audio vào repo.
Nhãn gồm onset, offset, kỹ thuật (IPT) và cao độ MIDI của từng nốt.

Lưu ý khi đọc kết quả: guzheng (đàn tranh Trung Quốc) KHÔNG phải đàn tranh Việt Nam. Hai nhạc cụ cùng họ đàn tranh
(zither), cùng cách gảy dây thép và cùng thang ngũ cung, nên dùng để ước lượng khả năng nhận nốt của micro; con số
đo được là số tham khảo cho đàn tranh Việt Nam cho tới khi có bản thu đàn Việt kèm ký âm (xem docs/05).

Dùng (cần pyarrow, soundfile):
  python tools/mic-eval/export_guzheng.py --arrow D:/tmp/guzheng/test.arrow --out D:/tmp/guzheng/export --seconds 30
"""

from __future__ import annotations

import argparse
import io
import json
from pathlib import Path

import numpy as np
import pyarrow as pa
import soundfile as sf


def read_table(path: Path) -> pa.Table:
    with pa.memory_map(str(path), "r") as source:
        try:
            return pa.ipc.open_stream(source).read_all()
        except pa.ArrowInvalid:
            source.seek(0)
            return pa.ipc.open_file(source).read_all()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--arrow", required=True, help="File .arrow của split (ví dụ default/test/data-00000-of-00001.arrow)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--seconds", type=float, default=30.0, help="Cắt bao nhiêu giây đầu mỗi bản ghi")
    ap.add_argument("--limit", type=int, default=5, help="Số bản ghi xuất ra")
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    table = read_table(Path(args.arrow))
    rows = table.to_pylist()[: args.limit]

    index = []
    for i, row in enumerate(rows):
        name = Path(row["audio"].get("path") or f"rec{i}").stem
        audio_bytes = row["audio"]["bytes"]
        data, sr = sf.read(io.BytesIO(audio_bytes), dtype="float32", always_2d=True)
        mono = data.mean(axis=1)
        n = int(min(len(mono), args.seconds * sr))
        mono = mono[:n]
        # Chrome --use-file-for-fake-audio-capture cần WAV PCM 16-bit.
        wav_path = out / f"{name}.wav"
        sf.write(wav_path, np.clip(mono, -1, 1), sr, subtype="PCM_16")

        lab = row["label"]
        notes = [
            {"onset": float(o), "offset": float(f), "midi": int(m), "ipt": int(t)}
            for o, f, m, t in zip(lab["onset_time"], lab["offset_time"], lab["note"], lab["IPT"])
            if float(o) < args.seconds
        ]
        for nt in notes:
            nt["offset"] = min(nt["offset"], args.seconds)
        # Nốt đơn âm: không chồng lấn với nốt nào khác (micro của app chỉ nhận đơn âm).
        mono_flags = []
        for k, nt in enumerate(notes):
            overlap = any(
                j != k and other["onset"] < nt["offset"] - 1e-6 and nt["onset"] < other["offset"] - 1e-6
                for j, other in enumerate(notes)
            )
            mono_flags.append(not overlap)
        for nt, flag in zip(notes, mono_flags):
            nt["mono"] = flag

        (out / f"{name}.json").write_text(json.dumps({"name": name, "sampleRate": sr, "notes": notes}, ensure_ascii=False), encoding="utf-8")
        index.append({"name": name, "wav": wav_path.name, "notes": len(notes), "mono": sum(mono_flags), "seconds": round(n / sr, 2)})
        print(f"{name}: {n / sr:.1f}s, {len(notes)} nốt, {sum(mono_flags)} nốt đơn âm")

    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

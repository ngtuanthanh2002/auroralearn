"""Chép nhạc đa âm bằng basic-pitch 0.4.0 qua model ONNX (onnxruntime).

Đã đọc source wheel basic-pitch 0.4.0:
  - `basic_pitch/__init__.py`: thử import coremltools, tflite_runtime, onnxruntime, tensorflow; chọn
    `_default_model_type` theo thứ tự TF → CoreML → TFLite → ONNX. Nếu KHÔNG có backend nào,
    `_default_model_type` không được gán → import basic_pitch lỗi NameError. ⇒ PHẢI cài onnxruntime.
  - `FilenameSuffix.onnx = "nmp.onnx"`, `build_icassp_2022_model_path(suffix)`; wheel có sẵn
    `saved_models/icassp_2022/nmp.onnx`.
  - `inference.Model(model_path)`: thử lần lượt TF → CoreML → TFLite → ONNX (bắt exception từng cái);
    ONNX dùng `ort.InferenceSession(path, providers=["CPUExecutionProvider"])` → chạy CPU (không dùng GPU).
  - `inference.predict(audio_path, model_or_model_path, onset_threshold, frame_threshold, minimum_note_length,
    minimum_frequency, maximum_frequency, multiple_pitch_bends, melodia_trick, debug_file, midi_tempo)`
    → (model_output, PrettyMIDI, note_events[(start_s, end_s, pitch_midi, amplitude, pitch_bends)]).
  - Đọc audio bằng `librosa.load(path, sr=22050, mono=True)`; note_creation dùng
    `librosa.core.cqt_frequencies(n_bins=..., fmin=..., bins_per_octave=...)`, `librosa.core.frames_to_time(..., sr=, hop_length=)`
    - đều truyền keyword nên KHỚP chữ ký keyword-only của librosa 1.0.0 (đối chiếu tĩnh; [CẦN VERIFY] chạy thật).
Khoảng giá trị `amplitude` [CẦN VERIFY] - được clip về 0..1.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

from ..theory.notes import RawNote

_MODEL: Any = None


def _load_model() -> Any:
    global _MODEL
    if _MODEL is None:
        import onnxruntime  # noqa: F401 - bắt buộc có trước khi import basic_pitch (xem docstring)
        from basic_pitch import FilenameSuffix, build_icassp_2022_model_path
        from basic_pitch.inference import Model

        _MODEL = Model(build_icassp_2022_model_path(FilenameSuffix.onnx))
    return _MODEL


def transcribe_basic_pitch(
    wav_path: str | Path,
    *,
    track: str | None,
    minimum_frequency: float | None = None,
    maximum_frequency: float | None = None,
) -> list[RawNote]:
    """Dùng ngưỡng mặc định của basic-pitch (không truyền để tránh đoán giá trị)."""
    from basic_pitch.inference import predict

    _, _, note_events = predict(
        str(wav_path),
        _load_model(),
        minimum_frequency=minimum_frequency,
        maximum_frequency=maximum_frequency,
    )
    notes: list[RawNote] = []
    for event in note_events:
        start, end, pitch, amplitude = event[0], event[1], event[2], event[3]
        if end <= start:
            continue
        notes.append(
            RawNote(midi=int(pitch), start=float(start), duration=float(end - start),
                    velocity=float(np.clip(amplitude, 0.0, 1.0)), track=track)
        )
    notes.sort(key=lambda n: (n.start, n.midi))
    return notes

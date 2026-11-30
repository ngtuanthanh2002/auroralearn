"""Pipeline audio - CHỈ chạy trên Kaggle GPU (cần extra `[audio]`).

Mọi thư viện nặng (torch, demucs, beat_this, torchcrepe, basic_pitch, librosa, onnxruntime)
được import BÊN TRONG hàm, không ở top-level, để `import pianoai_analyzer.audio` không kéo theo chúng.
"""

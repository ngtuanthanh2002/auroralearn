"""PianoAI analyzer.

QUAN TRỌNG: file này KHÔNG được import thư viện nặng (torch, demucs, basic_pitch, librosa...)
kể cả gián tiếp - server import package này mà không cài extra `[audio]`.
"""

__version__ = "0.1.0"
PIPELINE_VERSION = __version__

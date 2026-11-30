"""Định dạng bài hát nội bộ (schemaVersion 1) - bản Python của web/src/lib/song/types.ts.

Sửa một bên PHẢI sửa bên kia. Tên field giữ nguyên camelCase như JSON để không cần alias
(tránh phụ thuộc vào cấu hình alias thay đổi giữa các phiên bản pydantic).
Mọi thời gian tính bằng giây kể từ đầu bài.

Module này chỉ phụ thuộc pydantic - KHÔNG import thư viện AI nặng, để server có thể dùng chung.
"""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

Hand = Literal["left", "right"]
Difficulty = Literal["easy", "normal", "hard"]
SongSource = Literal["midi", "musicxml", "audio", "omr", "demo"]
TrackRole = Literal["melody", "accompaniment", "bass", "other"]


class SongNote(BaseModel):
    id: str
    midi: int = Field(ge=0, le=127)
    start: float = Field(ge=0)
    duration: float = Field(gt=0)
    velocity: float = Field(ge=0, le=1)
    hand: Optional[Hand] = None
    finger: Optional[Literal[1, 2, 3, 4, 5]] = None


class SongTrack(BaseModel):
    id: str
    name: str
    role: TrackRole
    notes: list[SongNote]


class ChordEvent(BaseModel):
    start: float
    end: float
    label: str
    midi: list[int]


class GuitarChordShape(BaseModel):
    frets: list[int]
    fingers: list[int]
    baseFret: int
    barres: list[int]
    midi: list[int]


class GuitarChordEvent(BaseModel):
    start: float
    end: float
    label: str
    shape: Optional[GuitarChordShape] = None
    strum: str


class PianoArrangement(BaseModel):
    difficulty: Difficulty
    notes: list[SongNote]


class SongMeta(BaseModel):
    title: str
    artist: Optional[str] = None
    source: SongSource
    durationSec: float = Field(ge=0)
    bpm: float = Field(gt=0)
    timeSignature: tuple[int, int]
    key: Optional[str] = None

    @field_validator("timeSignature")
    @classmethod
    def _check_time_signature(cls, v: tuple[int, int]) -> tuple[int, int]:
        """Tử số 1..64, mẫu số là lũy thừa của 2 (như MIDI quy định).

        Trước 2026-09-21 không kiểm: (4, 0) làm mọi lần xuất MusicXML của bài chia cho 0 (bài lưu rồi thì hỏng luôn),
        (0, 4) làm pipeline phối chia cho 0, tử số âm cho phách mạnh sai mà không báo lỗi.
        """
        num, den = v
        if not 1 <= num <= 64:
            raise ValueError(f"Tử số nhịp phải từ 1 tới 64, nhận {num}")
        if den not in (1, 2, 4, 8, 16, 32, 64):
            raise ValueError(f"Mẫu số nhịp phải là 1, 2, 4, 8, 16, 32 hoặc 64, nhận {den}")
        return v


class AnalysisInfo(BaseModel):
    pipelineVersion: str
    models: dict[str, str]
    warnings: list[str]
    edited: bool = False


class Arrangements(BaseModel):
    piano: dict[Difficulty, PianoArrangement] = Field(default_factory=dict)
    guitar: list[GuitarChordEvent] = Field(default_factory=list)


class Song(BaseModel):
    schemaVersion: Literal[1] = 1
    id: str
    meta: SongMeta
    beats: list[float]
    downbeats: list[float]
    tracks: list[SongTrack]
    chords: list[ChordEvent]
    arrangements: Arrangements
    analysis: Optional[AnalysisInfo] = None

"""Model request/response của API (tên field camelCase giống frontend, không dùng alias)."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class _EmailPassword(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=256)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not _EMAIL_RE.match(v):
            raise ValueError("Email không hợp lệ")
        return v


class RegisterIn(_EmailPassword):
    # Độ dài tối thiểu 8 - giá trị khởi điểm, cần tinh chỉnh theo chính sách bảo mật.
    password: str = Field(min_length=8, max_length=256)


class LoginIn(_EmailPassword):
    pass


class GoogleLoginIn(BaseModel):
    # ID token (JWT) mà Google Identity Services trả về trình duyệt.
    credential: str = Field(min_length=1, max_length=8192)


class ChangePasswordIn(BaseModel):
    currentPassword: str = Field(min_length=1, max_length=256)
    newPassword: str = Field(min_length=8, max_length=256)


class TimingIn(BaseModel):
    count: int = Field(ge=0)
    meanOffset: float
    meanAbsOffset: float = Field(ge=0)
    stdOffset: float = Field(ge=0)
    driftSlope: float
    onTimeRatio: float = Field(ge=0, le=1)


class ResultIn(BaseModel):
    overall: float = Field(ge=0, le=100)
    noteAccuracy: float = Field(ge=0, le=1)
    precision: float = Field(ge=0, le=1)
    f1: float = Field(ge=0, le=1)
    timing: TimingIn


class NoteEventIn(BaseModel):
    kind: Literal["hit", "wrong", "missed", "extra"]
    expectedId: Optional[str] = None
    expectedMidi: Optional[int] = Field(default=None, ge=0, le=127)
    expectedStart: Optional[float] = None
    playedMidi: Optional[int] = Field(default=None, ge=0, le=127)
    playedTime: Optional[float] = None
    offset: Optional[float] = None
    hand: Optional[Literal["left", "right"]] = None
    suggestedFinger: Optional[int] = Field(default=None, ge=1, le=5)
    detectedFinger: Optional[int] = Field(default=None, ge=1, le=5)


# Giới hạn số sự kiện mỗi buổi - giá trị khởi điểm, cần tinh chỉnh.
MAX_NOTE_EVENTS = 50_000


class SessionIn(BaseModel):
    songId: str
    difficulty: Literal["easy", "normal", "hard"]
    mode: Literal["wait", "play"]
    tempoFactor: float = Field(gt=0, le=4)
    hand: Literal["both", "left", "right"]
    inputSource: Literal["pointer", "keyboard", "midi", "mic", "camera"]
    startedAt: datetime
    durationSec: float = Field(ge=0)
    rangeStart: float = Field(ge=0)
    rangeEnd: float = Field(ge=0)
    result: ResultIn
    noteEvents: list[NoteEventIn] = Field(default_factory=list, max_length=MAX_NOTE_EVENTS)

    @model_validator(mode="after")
    def _range(self) -> "SessionIn":
        if self.rangeEnd < self.rangeStart:
            raise ValueError("rangeEnd phải ≥ rangeStart")
        return self


# ---------------------------------------------------------------------------
# Gói cước & thanh toán
# ---------------------------------------------------------------------------


class CheckoutIn(BaseModel):
    planCode: str = Field(min_length=1, max_length=40)


class RemindersIn(BaseModel):
    enabled: bool


class GrantPlanIn(BaseModel):
    """Admin cấp gói bằng tay (đền bù, tặng, tài khoản dùng thử)."""

    email: str = Field(max_length=254)
    planCode: str = Field(min_length=1, max_length=40)


class ConfirmWebhookIn(BaseModel):
    webhookUrl: str = Field(min_length=1, max_length=2000)


# ---------------------------------------------------------------------------
# Tổ chức (trường) và lớp học
# ---------------------------------------------------------------------------


class OrgIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    contactEmail: Optional[str] = Field(default=None, max_length=254)
    seatLimit: int = Field(default=0, ge=0, le=100000)
    teacherLimit: int = Field(default=5, ge=0, le=10000)
    studentsPerTeacher: int = Field(default=20, ge=0, le=100000)
    uploadQuotaMonthly: int = Field(default=50, ge=0, le=100000)
    termStart: datetime
    termEnd: datetime
    note: Optional[str] = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def _term(self) -> "OrgIn":
        if self.termEnd <= self.termStart:
            raise ValueError("Ngày kết thúc kì phải sau ngày bắt đầu")
        return self


class OrgUpdateIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    contactEmail: Optional[str] = Field(default=None, max_length=254)
    seatLimit: Optional[int] = Field(default=None, ge=0, le=100000)
    teacherLimit: Optional[int] = Field(default=None, ge=0, le=10000)
    studentsPerTeacher: Optional[int] = Field(default=None, ge=0, le=100000)
    uploadQuotaMonthly: Optional[int] = Field(default=None, ge=0, le=100000)
    termStart: Optional[datetime] = None
    termEnd: Optional[datetime] = None
    note: Optional[str] = Field(default=None, max_length=2000)


class OrgMemberIn(BaseModel):
    email: str = Field(max_length=254)
    role: Literal["owner", "teacher", "student"] = "student"


class ClassIn(BaseModel):
    orgId: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)


class ClassUpdateIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)
    archived: Optional[bool] = None


class JoinClassIn(BaseModel):
    joinCode: str = Field(min_length=1, max_length=32)

    @field_validator("joinCode")
    @classmethod
    def _code(cls, v: str) -> str:
        return v.strip().upper()


class AssignmentIn(BaseModel):
    songId: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=200)
    instructions: Optional[str] = Field(default=None, max_length=4000)
    difficulty: Literal["easy", "normal", "hard"] = "easy"
    hand: Literal["both", "left", "right"] = "both"
    targetScore: float = Field(default=80.0, ge=0, le=100)
    minTempo: float = Field(default=0.8, gt=0, le=4)
    dueAt: Optional[datetime] = None


class AssignmentUpdateIn(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    instructions: Optional[str] = Field(default=None, max_length=4000)
    difficulty: Optional[Literal["easy", "normal", "hard"]] = None
    hand: Optional[Literal["both", "left", "right"]] = None
    targetScore: Optional[float] = Field(default=None, ge=0, le=100)
    minTempo: Optional[float] = Field(default=None, gt=0, le=4)
    dueAt: Optional[datetime] = None
    archived: Optional[bool] = None


class TeacherCommentIn(BaseModel):
    comment: str = Field(max_length=2000)


# ---------------------------------------------------------------------------
# Quên mật khẩu và xác minh email
# ---------------------------------------------------------------------------


class ForgotPasswordIn(BaseModel):
    email: str = Field(max_length=254)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return v.strip().lower()


class TokenIn(BaseModel):
    token: str = Field(min_length=1, max_length=512)


class ResetPasswordIn(TokenIn):
    newPassword: str = Field(min_length=8, max_length=256)


# --- Mini game ---


class GameTapIn(BaseModel):
    lane: int = Field(ge=0, le=3)
    t: float


class GameScoreIn(BaseModel):
    # Lượt do `POST /game/attempts` cấp.
    attemptId: int
    # Thời điểm từng lần bấm trên trục thời gian của bài (giây, đã bù độ trễ ở trình duyệt). Máy chủ tự chấm lại.
    taps: list[GameTapIn] = Field(max_length=20000)


class NicknameIn(BaseModel):
    nickname: str

    @field_validator("nickname")
    @classmethod
    def _clean(cls, v: str) -> str:
        v = " ".join(v.split())
        if not 2 <= len(v) <= 20:
            raise ValueError("Biệt danh dài 2 đến 20 ký tự")
        if not all(ch.isalnum() or ch in " _.-" for ch in v):
            raise ValueError("Biệt danh chỉ gồm chữ, số, khoảng trắng và các dấu _ . -")
        return v

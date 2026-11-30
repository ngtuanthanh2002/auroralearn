"""Nghiệp vụ bài hát dùng chung giữa các router/worker: quyền truy cập, tạo/cập nhật bản ghi."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy import update
from sqlalchemy.orm import defer
from sqlmodel import Session, delete, select

from app.models import (
    Assignment,
    AssignmentResult,
    ClassMember,
    ClassRoom,
    CopyrightReport,
    GameAttempt,
    GameScore,
    PracticeSession,
    SongRecord,
    SongVersion,
    User,
    iso_utc,
    utcnow,
)
from app.song_schema import Song


def can_read(record: SongRecord, user: Optional[User]) -> bool:
    return record.is_public or (user is not None and (user.is_admin or user.id == record.owner_id))


def can_write(record: SongRecord, user: Optional[User]) -> bool:
    return user is not None and (user.is_admin or user.id == record.owner_id)


def assigned_to_user(session: Session, song_id: str, user: Optional[User]) -> bool:
    """Bài đang được giao cho một lớp người dùng tham gia (học sinh) hoặc phụ trách (giáo viên).

    Nhờ vậy giáo viên giao được cả bài riêng tư của mình: học sinh trong lớp mở được bài đó mà
    bài vẫn không xuất hiện trong thư viện công khai.
    """
    if user is None:
        return False
    class_ids = {
        m.class_id for m in session.exec(select(ClassMember).where(ClassMember.user_id == user.id)).all()
    }
    class_ids.update(
        c.id for c in session.exec(select(ClassRoom).where(ClassRoom.teacher_id == user.id)).all()
    )
    if not class_ids:
        return False
    found = session.exec(
        select(Assignment).where(
            Assignment.song_id == song_id,
            Assignment.class_id.in_(class_ids),  # type: ignore[attr-defined]
            Assignment.archived == False,  # noqa: E712
        )
    ).first()
    return found is not None


# Cột `data` (Song JSON) nặng khoảng 146 KB mỗi bài thật (đo 2026-09-20). Chỗ nào chỉ cần tiêu đề, độ dài, quyền thì
# hoãn nạp cột này: trang Tiến độ gọi GET /songs?limit=500 từng kéo cả Song JSON của 500 bài từ Supabase chỉ để hiện tên.
WITHOUT_DATA = defer(SongRecord.data)  # type: ignore[arg-type]


def get_readable(session: Session, song_id: str, user: Optional[User], *, with_data: bool = True) -> SongRecord:
    record = session.get(SongRecord, song_id, options=None if with_data else [WITHOUT_DATA])
    if record is None or not (can_read(record, user) or assigned_to_user(session, song_id, user)):
        # Không phân biệt "không tồn tại" và "không có quyền" để tránh lộ bài riêng tư.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy bài hát")
    return record


def get_writable(session: Session, song_id: str, user: User) -> SongRecord:
    record = get_readable(session, song_id, user)
    if not can_write(record, user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ chủ sở hữu hoặc admin được sửa bài này")
    return record


# Trung vị khoảng cách giữa hai beat phải từ 0,1 giây trở lên (tức nhịp độ tối đa 600 phách/phút). Beat dày hơn thì
# pipeline phối sinh ra cả chục nghìn phách giả (đo 2026-09-21: 5.000 nốt với beat cách 0,05 giây mất 33 giây). Dùng
# TRUNG VỊ chứ không dùng khoảng nhỏ nhất: bài đọc từ ảnh sheet trên production có chỗ hai beat cách nhau 0,125 giây.
MIN_MEDIAN_BEAT_GAP_SEC = 0.1


def _check_timeline(
    *,
    note_count: int,
    last_time: float,
    beats: list[float],
    other_counts: dict[str, int],
    max_notes: int,
    max_duration: float,
) -> None:
    if note_count > max_notes:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE,
            f"Bài có {note_count} nốt, vượt giới hạn {max_notes} nốt mỗi bài.",
        )
    if last_time > max_duration:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE,
            f"Bài dài {last_time:.0f} giây, vượt giới hạn {max_duration:.0f} giây mỗi bài.",
        )
    for name, n in other_counts.items():
        if n > max_notes:
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"Bài có quá nhiều {name} ({n}).")
    if len(beats) > max_notes:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"Bài có quá nhiều phách ({len(beats)}).")
    if len(beats) >= 2:
        ordered = sorted(beats)
        gaps = sorted(b - a for a, b in zip(ordered, ordered[1:]))
        median = gaps[len(gaps) // 2]
        if median < MIN_MEDIAN_BEAT_GAP_SEC:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                f"Các phách cách nhau quá sát ({median:.3f} giây), tối thiểu {MIN_MEDIAN_BEAT_GAP_SEC} giây.",
            )


def check_song_size(song: Song, settings: Any) -> None:
    """Chặn payload khổng lồ: mọi endpoint nhận Song JSON đều gọi hàm này trước khi xử lý."""
    notes = [n for t in song.tracks for n in t.notes] + [n for a in song.arrangements.piano.values() for n in a.notes]
    ends = [n.start + n.duration for n in notes]
    ends += [c.end for c in song.chords] + [c.start for c in song.chords]
    ends += [g.end for g in song.arrangements.guitar]
    ends += list(song.beats) + list(song.downbeats)
    _check_timeline(
        note_count=len(notes),
        last_time=max(ends, default=0.0),
        beats=list(song.beats),
        other_counts={
            "hợp âm": len(song.chords),
            "hợp âm guitar": len(song.arrangements.guitar),
            "phách mạnh": len(song.downbeats),
        },
        max_notes=settings.max_song_notes,
        max_duration=settings.max_song_duration_sec,
    )


def check_imported_size(imported: Any, settings: Any) -> None:
    """Như `check_song_size` nhưng cho file MIDI/MusicXML vừa đọc, TRƯỚC khi chạy pipeline dựng bài."""
    ends = [n.start + n.duration for n in imported.notes] + list(imported.beats) + list(imported.downbeats)
    _check_timeline(
        note_count=len(imported.notes),
        last_time=max(ends, default=0.0),
        beats=list(imported.beats),
        other_counts={"phách mạnh": len(imported.downbeats)},
        max_notes=settings.max_song_notes,
        max_duration=settings.max_song_duration_sec,
    )


PREVIEW_MAX_NOTES = 120
PREVIEW_BARS = 8


def build_preview(song: Song) -> dict[str, Any]:
    """Ảnh xem trước cho thư viện: nốt của `PREVIEW_BARS` ô nhịp đầu (tối đa `PREVIEW_MAX_NOTES` nốt), lấy từ bản phối
    "normal" nếu có, không thì từ mọi track. Mỗi nốt là [start, midi, duration, hand] với hand 0 = trái, 1 = phải.
    Web vẽ piano-roll thu nhỏ từ dữ liệu này (components/library/SongThumb.tsx) nên GET /songs không phải nạp `data`."""
    piano = song.arrangements.piano if song.arrangements is not None else {}
    arrangement = piano.get("normal") if isinstance(piano, dict) else None
    notes = list(arrangement.notes) if arrangement is not None and arrangement.notes else [n for t in song.tracks for n in t.notes]
    if song.downbeats and len(song.downbeats) >= 2:
        bar = song.downbeats[1] - song.downbeats[0]
    elif song.beats and len(song.beats) >= 2:
        bar = (song.beats[1] - song.beats[0]) * (song.meta.timeSignature[0] if song.meta.timeSignature else 4)
    else:
        bar = 60.0 / max(song.meta.bpm, 1.0) * 4
    span = max(min(bar * PREVIEW_BARS, song.meta.durationSec or bar * PREVIEW_BARS), 1.0)
    picked = sorted((n for n in notes if n.start < span), key=lambda n: (n.start, n.midi))[:PREVIEW_MAX_NOTES]
    return {
        "span": round(span, 3),
        "notes": [[round(n.start, 3), n.midi, round(n.duration, 3), 0 if n.hand == "left" else 1] for n in picked],
    }


def apply_song(record: SongRecord, song: Song) -> None:
    record.title = song.meta.title
    record.artist = song.meta.artist
    record.source = song.meta.source
    record.duration_sec = song.meta.durationSec
    record.bpm = song.meta.bpm
    record.key = song.meta.key
    record.data = song.model_dump(mode="json")
    record.preview = build_preview(song)
    record.updated_at = utcnow()


def ensure_preview(session: Session, record: SongRecord) -> None:
    """Bài lưu trước khi có cột preview: tính bù một lần (phải nạp `data` của riêng bài đó) rồi ghi lại."""
    if record.preview is not None:
        return
    full = session.get(SongRecord, record.id)
    if full is None:
        return
    try:
        full.preview = build_preview(Song.model_validate(full.data))
    except Exception:  # dữ liệu cũ không hợp lệ: để rỗng, web vẽ nền trống
        full.preview = {"span": 1.0, "notes": []}
    session.add(full)
    session.commit()
    record.preview = full.preview


def new_record(song: Song, owner_id: int, *, is_public: bool = False, job_id: Optional[str] = None) -> SongRecord:
    """`is_public=True` chỉ dùng cho bài hệ thống (bài mẫu). Bài người dùng tải lên đi qua `set_visibility`."""
    record = SongRecord(
        id=song.id,
        owner_id=owner_id,
        title=song.meta.title,
        source=song.meta.source,
        is_public=is_public,
        publish_state="public" if is_public else "private",
        data={},
        job_id=job_id,
    )
    apply_song(record, song)
    return record


def song_summary(
    record: SongRecord,
    owner: Optional[User],
    viewer: Optional[User] = None,
    my_best: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """`viewer` là người đang xem: chỉ chủ sở hữu và admin mới thấy email chủ bài (tránh lộ email cho khách).
    `my_best`: điểm cao nhất và số buổi tập của người xem với bài này (None = chưa chơi hoặc chưa đăng nhập)."""
    show_email = viewer is not None and (viewer.is_admin or viewer.id == record.owner_id)
    owner_info = None
    if owner is not None:
        owner_info = {"id": owner.id, "email": owner.email} if show_email else {"id": owner.id}
    return {
        "id": record.id,
        "preview": record.preview,
        "myBest": my_best,
        "title": record.title,
        "artist": record.artist,
        "source": record.source,
        "durationSec": record.duration_sec,
        "bpm": record.bpm,
        "key": record.key,
        "isPublic": record.is_public,
        "publishState": record.publish_state if show_email else ("public" if record.is_public else "private"),
        "moderationNote": record.moderation_note if show_email else None,
        "createdAt": iso_utc(record.created_at),
        "updatedAt": iso_utc(record.updated_at),
        "owner": owner_info,
        "canEdit": can_write(record, viewer),
        "hasOriginalMidi": record.midi_key is not None,
        "hasOriginalMusicxml": record.musicxml_key is not None,
        "coverUrl": cover_url(record),
    }


def cover_url(record: SongRecord) -> Optional[str]:
    """Đường dẫn ảnh bìa (tương đối với gốc API). `v` đổi theo file nên đổi ảnh là đổi URL."""
    if not record.cover_key:
        return None
    version = record.cover_key.rsplit("/", 1)[-1].split(".", 1)[0]
    return f"/api/songs/{record.id}/cover?v={version}"


# ---------------------------------------------------------------------------
# Công khai bài: người dùng thường chỉ ĐỀ NGHỊ, admin duyệt (giảm rủi ro bản quyền)
# ---------------------------------------------------------------------------

PUBLISH_STATES = ("private", "pending", "public", "rejected", "removed")


def set_visibility(record: SongRecord, user: User, want_public: bool) -> None:
    """Đổi chế độ hiển thị theo yêu cầu của `user` (chưa commit).

    Admin: công khai / riêng tư ngay. Chủ bài: bật = gửi đề nghị (chờ duyệt), tắt = riêng tư ngay (rút đề nghị).
    Bài đã bị gỡ do báo vi phạm bản quyền thì chủ bài không đề nghị lại được (chỉ admin mở lại).
    """
    now = utcnow()
    if user.is_admin:
        record.is_public = want_public
        record.publish_state = "public" if want_public else "private"
        record.publish_requested_at = None
        record.moderation_note = None
        return
    if not want_public:
        if record.publish_state != "removed":
            record.publish_state = "private"
            record.moderation_note = None
        record.is_public = False
        record.publish_requested_at = None
        return
    if record.publish_state == "removed":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Bài này đã bị gỡ khỏi thư viện chung do có báo cáo vi phạm bản quyền, không đề nghị công khai lại được.",
        )
    if record.publish_state in ("pending", "public"):
        return
    record.is_public = False
    record.publish_state = "pending"
    record.publish_requested_at = now
    record.moderation_note = None


def content_changed_by_owner(record: SongRecord, user: User) -> None:
    """Chủ bài sửa NỘI DUNG bài đang công khai -> quay về chờ duyệt (tránh đổi nội dung sau khi đã được duyệt)."""
    if user.is_admin or record.publish_state != "public":
        return
    record.is_public = False
    record.publish_state = "pending"
    record.publish_requested_at = utcnow()


def moderate(record: SongRecord, admin: User, approve: bool, note: Optional[str]) -> None:
    if record.publish_state != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, "Bài không ở trạng thái chờ duyệt")
    record.is_public = approve
    record.publish_state = "public" if approve else "rejected"
    record.moderation_note = (note or "").strip() or None
    record.publish_requested_at = None


RIGHTS_REQUIRED_MESSAGE = (
    "Bạn cần xác nhận có quyền sử dụng bản nhạc này (bản nhạc của bạn, đã hết thời hạn bảo hộ, "
    "hoặc được chủ sở hữu cho phép) trước khi tải lên."
)


def require_rights(confirmed: bool) -> datetime:
    """Người tải lên phải tick ô cam kết quyền sử dụng; trả thời điểm cam kết để lưu làm bằng chứng."""
    if not confirmed:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, RIGHTS_REQUIRED_MESSAGE)
    return utcnow()


def delete_song_record(session: Session, storage: Any, record: SongRecord) -> None:
    """Xóa hẳn một bài cùng mọi dữ liệu phụ thuộc và file (commit luôn). Báo cáo vi phạm được GIỮ LẠI (song_id về NULL)."""
    song_id = record.id
    # Bài này có thể đang được giao cho lớp: xóa kết quả trước, rồi bài giao, rồi mới tới buổi tập
    # (assignment_results.best_session_id trỏ tới buổi tập, assignments.song_id trỏ tới bài).
    assignment_ids = [a.id for a in session.exec(select(Assignment).where(Assignment.song_id == song_id)).all()]
    if assignment_ids:
        session.exec(
            delete(AssignmentResult).where(AssignmentResult.assignment_id.in_(assignment_ids))  # type: ignore[call-overload,attr-defined]
        )
        session.exec(delete(Assignment).where(Assignment.song_id == song_id))  # type: ignore[call-overload]
    session.exec(delete(SongVersion).where(SongVersion.song_id == song_id))  # type: ignore[call-overload]
    session.exec(delete(PracticeSession).where(PracticeSession.song_id == song_id))  # type: ignore[call-overload]
    # Lượt chơi trỏ tới dòng điểm nên phải xóa trước.
    session.exec(delete(GameAttempt).where(GameAttempt.song_id == song_id))  # type: ignore[call-overload]
    session.exec(delete(GameScore).where(GameScore.song_id == song_id))  # type: ignore[call-overload]
    session.exec(update(CopyrightReport).where(CopyrightReport.song_id == song_id).values(song_id=None))  # type: ignore[call-overload,arg-type]
    job_id = record.job_id
    session.delete(record)
    session.commit()
    storage.delete(f"songs/{song_id}")
    if job_id:
        # File người dùng tải lên nằm ở jobs/{job_id}/: xóa bài thì xóa luôn, không giữ lại.
        storage.delete(f"jobs/{job_id}")

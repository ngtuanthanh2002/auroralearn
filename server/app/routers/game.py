"""Mini game mũi tên: một bài, một cấp độ, mỗi tài khoản 1 lượt (khách đổi từ 2 lượt ngày 2026-11-09).

Xếp hạng (khách lo nhiều người cùng đạt điểm tối đa 14.250): điểm cao hơn; bằng điểm thì độ lệch trung bình nhỏ hơn;
vẫn bằng thì ai hoàn thành trước (`_rank_key`). Dòng chơi trước khi có cột độ lệch xếp sau các dòng cùng điểm có độ lệch.

Mọi endpoint đều bắt đăng nhập (khách: "bắt buộc đăng nhập mới hiện chữ minigame và cho phép chơi, không cho chơi thử").

Lượt chơi được tính NGAY KHI BẤM BẮT ĐẦU (`POST /game/attempts`), không phải lúc nộp điểm: nếu tính lúc nộp thì thấy
chơi dở chỉ cần tải lại trang là được chơi tiếp, giới hạn số lượt thành vô nghĩa. Thoát giữa chừng vẫn mất lượt.
Ràng buộc duy nhất (user, bài, số lượt) chặn bấm Bắt đầu đồng thời ở hai thẻ để lấy thêm lượt.

Khách có trao thưởng cho người đứng đầu bảng -> điểm chỉ được ghi sau khi máy chủ chấm lại từ danh sách lần bấm, và thời
gian chơi tính theo đồng hồ MÁY CHỦ từ lúc bắt đầu lượt. Bảng hiện BIỆT DANH, không hiện email.
"""

from __future__ import annotations

import math
from datetime import timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.auth import get_current_user, require_admin
from app.db import get_session
from app.models import GameAttempt, GameScore, User, iso_utc, utcnow
from app.routers.auth import user_to_dict
from app.schemas import GameScoreIn, NicknameIn
from app.services import game
from app.services.xlsx import build_xlsx

router = APIRouter(prefix="/game", tags=["game"])

LEADERBOARD_SIZE = 20
SONG_ID = game.GAME_SONG_ID
LEVEL = game.GAME_LEVEL


def _rank_key(row: GameScore) -> tuple:
    error = row.mean_error_ms if row.mean_error_ms is not None else math.inf
    return (-row.score, error, row.created_at, row.id)


def _ranking(session: Session) -> list[GameScore]:
    """Dòng tốt nhất của từng người, đã xếp hạng (tài khoản chơi từ thời 2 lượt có thể có hai dòng)."""
    rows = session.exec(select(GameScore).where(GameScore.song_id == SONG_ID, GameScore.difficulty == LEVEL)).all()
    best: dict[int, GameScore] = {}
    for row in sorted(rows, key=_rank_key):
        best.setdefault(row.user_id, row)
    return list(best.values())


def _rank_of(ranking: list[GameScore], user_id: Optional[int]) -> Optional[int]:
    return next((i + 1 for i, row in enumerate(ranking) if row.user_id == user_id), None)


def _leaderboard(session: Session, viewer: User, ranking: Optional[list[GameScore]] = None) -> dict:
    ranking = _ranking(session) if ranking is None else ranking
    top = ranking[:LEADERBOARD_SIZE]
    users = {u.id: u for u in session.exec(select(User).where(User.id.in_([s.user_id for s in top]))).all()} if top else {}  # type: ignore[attr-defined]
    rows: list[dict] = []
    for i, s in enumerate(top):
        u = users.get(s.user_id)
        rows.append(
            {
                "rank": i + 1,
                "userId": s.user_id,
                "nickname": (u.nickname if u and u.nickname else "Người chơi"),
                "score": s.score,
                "maxCombo": s.max_combo,
                "accuracy": s.accuracy,
                "meanErrorMs": s.mean_error_ms,
                "createdAt": iso_utc(s.created_at),
            }
        )
    my_rank = _rank_of(ranking, viewer.id)
    me = None
    if my_rank is not None:
        me = {"rank": my_rank, "score": ranking[my_rank - 1].score}
    return {"rows": rows, "players": len(ranking), "me": me}


def _attempts(session: Session, user: User) -> dict:
    rows = session.exec(
        select(GameAttempt, GameScore.score)
        .join(GameScore, GameAttempt.score_id == GameScore.id, isouter=True)  # type: ignore[arg-type]
        .where(GameAttempt.user_id == user.id, GameAttempt.song_id == SONG_ID)
        .order_by(GameAttempt.attempt_no)  # type: ignore[arg-type]
    ).all()
    return {
        "max": game.MAX_ATTEMPTS,
        "used": len(rows),
        "remaining": max(0, game.MAX_ATTEMPTS - len(rows)),
        # score null: lượt đã bắt đầu nhưng không có kết quả (thoát giữa chừng)
        "items": [{"no": a.attempt_no, "score": score} for a, score in rows],
    }


@router.get("/state")
def state(session: Session = Depends(get_session), user: User = Depends(get_current_user)) -> dict:
    """Mọi thứ trang game cần trong một lượt gọi: chart, số lượt của người xem, bảng xếp hạng."""
    return {"chart": game.chart_to_dict(), "attempts": _attempts(session, user), "leaderboard": _leaderboard(session, user)}


@router.post("/attempts", status_code=status.HTTP_201_CREATED)
def start_attempt(session: Session = Depends(get_session), user: User = Depends(get_current_user)) -> dict:
    if not user.nickname:
        raise HTTPException(status.HTTP_409_CONFLICT, "Hãy đặt biệt danh trước khi chơi")
    used = int(
        session.exec(select(func.count()).select_from(GameAttempt).where(GameAttempt.user_id == user.id, GameAttempt.song_id == SONG_ID)).one()
    )
    if used >= game.MAX_ATTEMPTS:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Bạn đã dùng hết lượt chơi")
    attempt = GameAttempt(user_id=user.id, song_id=SONG_ID, attempt_no=used + 1)
    session.add(attempt)
    try:
        session.commit()
    except IntegrityError:
        # Hai yêu cầu cùng lúc tranh một số lượt: yêu cầu thua không được cấp thêm lượt.
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Lượt chơi đang được bắt đầu ở nơi khác")
    session.refresh(attempt)
    return {"attemptId": attempt.id, "no": attempt.attempt_no, "attempts": _attempts(session, user)}


@router.post("/scores", status_code=status.HTTP_201_CREATED)
def submit_score(body: GameScoreIn, session: Session = Depends(get_session), user: User = Depends(get_current_user)) -> dict:
    attempt = session.get(GameAttempt, body.attemptId)
    if attempt is None or attempt.user_id != user.id or attempt.song_id != SONG_ID:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy lượt chơi")
    chart = game.CHART
    taps = [game.Tap(t=float(tp.t), lane=int(tp.lane)) for tp in body.taps]
    reason = game.validate_taps(chart, taps, game.DURATION_SEC)
    # Đồng hồ máy chủ từ lúc bắt đầu lượt, không tin thời gian do trình duyệt báo.
    if reason is None and (utcnow() - attempt.started_at).total_seconds() < 0.9 * (chart[-1].t - chart[0].t):
        reason = "Thời gian chơi ngắn hơn độ dài bài"
    if reason is not None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, reason)
    result = game.score_taps(chart, taps)

    if attempt.score_id is None:
        row = GameScore(
            user_id=user.id,
            song_id=SONG_ID,
            difficulty=LEVEL,
            score=result.score,
            max_combo=result.max_combo,
            perfect=result.perfect,
            good=result.good,
            miss=result.miss,
            accuracy=round(result.accuracy, 4),
            mean_error_ms=result.mean_error_ms,
        )
        session.add(row)
        session.flush()
        # Gắn điểm vào lượt theo kiểu nguyên tử: hai yêu cầu nộp cùng lúc thì chỉ một yêu cầu được ghi.
        claimed = session.exec(
            update(GameAttempt).where(GameAttempt.id == attempt.id, GameAttempt.score_id.is_(None)).values(score_id=row.id)  # type: ignore[attr-defined,call-overload]
        )
        if claimed.rowcount == 1:
            session.commit()
        else:
            session.rollback()
        session.refresh(attempt)
    # Tới đây lượt đã có điểm. Trình duyệt gửi lại sau lỗi mạng thì trả đúng kết quả cũ, không ghi thêm dòng.
    stored = session.get(GameScore, attempt.score_id)
    assert stored is not None
    ranking = _ranking(session)
    return {
        "id": stored.id,
        **result.to_dict(),
        "score": stored.score,
        "meanErrorMs": stored.mean_error_ms,
        "maxScore": game.max_score(len(chart)),
        "rank": _rank_of(ranking, user.id),
        "players": len(ranking),
        "attempts": _attempts(session, user),
        "leaderboard": _leaderboard(session, user, ranking),
    }


@router.put("/nickname")
def set_nickname(
    body: NicknameIn,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    taken = session.exec(select(User.id).where(func.lower(User.nickname) == body.nickname.lower(), User.id != user.id)).first()
    if taken is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Biệt danh này đã có người dùng")
    user.nickname = body.nickname
    session.add(user)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Biệt danh này đã có người dùng")
    session.refresh(user)
    return user_to_dict(user)


VN_TZ = timezone(timedelta(hours=7))

PLAYERS_HEADER = [
    "Hạng", "Biệt danh", "Email", "Điểm", "Độ lệch TB (ms)", "Chính xác (%)", "Combo cao nhất", "Chuẩn", "Tốt",
    "Trượt", "Trạng thái", "Bắt đầu lượt (giờ VN)", "Nộp điểm (giờ VN)", "Số lượt đã dùng", "Liên kết Google",
    "Email đã xác minh", "Tài khoản admin", "Ngày tạo tài khoản (giờ VN)",
]
PLAYERS_WIDTHS = [7, 22, 32, 10, 15, 13, 14, 8, 8, 8, 22, 21, 21, 15, 15, 17, 15, 26]


def _vn(dt) -> Optional[str]:
    return dt.replace(tzinfo=timezone.utc).astimezone(VN_TZ).strftime("%Y-%m-%d %H:%M:%S") if dt else None


def players_rows(session: Session) -> list[list]:
    """Mọi tài khoản đã bấm Bắt đầu ít nhất một lần: người có điểm theo đúng thứ hạng trên bảng, sau đó người bỏ dở.

    3 câu SQL cố định (xếp hạng, lượt chơi, người dùng), không phụ thuộc số người chơi.
    """
    ranking = _ranking(session)
    attempts = session.exec(
        select(GameAttempt).where(GameAttempt.song_id == SONG_ID).order_by(GameAttempt.started_at)  # type: ignore[arg-type]
    ).all()
    by_user: dict[int, list[GameAttempt]] = {}
    for a in attempts:
        by_user.setdefault(a.user_id, []).append(a)
    ids = {s.user_id for s in ranking} | set(by_user)
    users = {u.id: u for u in session.exec(select(User).where(User.id.in_(ids))).all()} if ids else {}  # type: ignore[attr-defined]

    def account(uid: int) -> list:
        u = users.get(uid)
        if u is None:
            return [None, None, None, None, None]
        return [len(by_user.get(uid, [])), u.google_sub is not None, u.email_verified, u.is_admin, _vn(u.created_at)]

    rows: list[list] = []
    for i, s in enumerate(ranking):
        u = users.get(s.user_id)
        started = next((a.started_at for a in by_user.get(s.user_id, []) if a.score_id == s.id), None)
        rows.append([
            i + 1,
            u.nickname if u else None,
            u.email if u else None,
            s.score,
            None if s.mean_error_ms is None else round(s.mean_error_ms, 1),
            round(s.accuracy * 100, 1),
            s.max_combo,
            s.perfect,
            s.good,
            s.miss,
            "Đã có điểm",
            _vn(started),
            _vn(s.created_at),
            *account(s.user_id),
        ])
    ranked = {s.user_id for s in ranking}
    rest = sorted((uid for uid in by_user if uid not in ranked), key=lambda uid: by_user[uid][0].started_at)
    for uid in rest:
        u = users.get(uid)
        rows.append([
            None, u.nickname if u else None, u.email if u else None, None, None, None, None, None, None, None,
            "Bỏ dở, không có điểm", _vn(by_user[uid][0].started_at), None, *account(uid),
        ])
    return rows


@router.get("/admin/players.xlsx")
def export_players(session: Session = Depends(get_session), _: User = Depends(require_admin)) -> Response:
    """Danh sách mọi người chơi kèm EMAIL để liên hệ trao thưởng (khách hỏi 2026-11-15). Chỉ admin; bảng xếp hạng công
    khai vẫn chỉ hiện biệt danh."""
    stamp = utcnow().replace(tzinfo=timezone.utc).astimezone(VN_TZ).strftime("%Y%m%d-%H%M")
    data = build_xlsx(PLAYERS_HEADER, players_rows(session), sheet_name="Người chơi", widths=PLAYERS_WIDTHS)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="aurora-mini-game-{stamp}.xlsx"', "Cache-Control": "no-store"},
    )

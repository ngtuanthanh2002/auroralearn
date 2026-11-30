"""Trợ lý trả lời người dùng: một endpoint gửi câu trả lời theo kiểu chảy chữ (SSE) và một endpoint báo trạng thái.

Khóa API của nhà cung cấp NẰM Ở ĐÂY, không bao giờ xuống trình duyệt: web chỉ gọi `/api/chat`.

Lịch sử trò chuyện lấy từ CƠ SỞ DỮ LIỆU theo `sessionId`, không lấy từ phần trình duyệt gửi lên. Nếu tin lịch sử do
trình duyệt gửi thì ai cũng bịa được "lượt trước trợ lý đã hứa hoàn tiền" rồi bắt trợ lý nói tiếp.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Iterator, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from app.auth import get_current_user_optional
from app.db import get_session
from app.models import ChatMessage, User
from app.services import billing, chat

log = logging.getLogger("pianoai.chat")

router = APIRouter(prefix="/chat", tags=["chat"])

SESSION_ID_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


class ChatRequest(BaseModel):
    # Trần cứng ở lớp kiểm đầu vào; giới hạn thật (`chat_max_chars`, mặc định 1000) kiểm trong endpoint để báo lỗi dễ hiểu.
    message: str = Field(min_length=1, max_length=20_000)
    sessionId: str = Field(max_length=64)
    # Đường dẫn trang đang mở, để trợ lý hiểu "chỗ này".
    path: Optional[str] = Field(default=None, max_length=2048)


def _limit_message(allow: billing.ChatAllowance) -> str:
    if allow.kind == "guest":
        return "Đăng nhập để hỏi trợ lý. Mỗi tài khoản mới có 10 lượt hỏi dùng thử."
    if allow.kind == "education":
        return "Gói Education không có trợ lý AI. Liên hệ giáo viên của bạn khi cần hỗ trợ."
    if allow.kind == "premium":
        return f"Bạn đã dùng hết {allow.quota} lượt hỏi trợ lý của kỳ Premium hiện tại."
    return (
        f"Bạn đã dùng hết {allow.quota} lượt hỏi trợ lý dùng thử. Lượt dùng thử không cấp lại; "
        "gói Premium có thêm lượt hỏi theo từng kỳ."
    )


def _history(session: Session, session_id: str, user: Optional[User], limit: int) -> list[chat.ChatTurn]:
    """Các lượt gần nhất của ĐÚNG cuộc trò chuyện này và đúng chủ nhân của nó."""
    stmt = select(ChatMessage).where(ChatMessage.session_id == session_id)
    stmt = stmt.where(ChatMessage.user_id == user.id) if user is not None else stmt.where(ChatMessage.user_id.is_(None))
    rows = session.exec(stmt.order_by(ChatMessage.id.desc()).limit(limit * 2)).all()  # type: ignore[attr-defined]
    return [chat.ChatTurn(role=m.role, content=m.content) for m in reversed(rows)]


@router.get("/status")
def chat_status(
    request: Request,
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
) -> dict:
    """Web hỏi trước khi vẽ nút trợ lý: chưa cấu hình khóa thì ẩn luôn, khỏi bấm vào rồi báo lỗi."""
    settings = request.app.state.settings
    if not settings.chat_enabled:
        return {"enabled": False, "remaining": 0, "quota": 0}
    ent = billing.resolve_entitlement(session, user, settings)
    allow = billing.chat_allowance(session, user, settings, ent)
    return {
        "enabled": True,
        "quota": allow.quota,
        "remaining": allow.remaining,
        "kind": allow.kind,
        "signedIn": user is not None,
        # Câu báo khi không còn lượt, để web hiện ngay thay vì chờ người dùng gõ rồi mới báo.
        "limitMessage": _limit_message(allow) if allow.remaining <= 0 else None,
    }


@router.post("")
def chat_send(
    body: ChatRequest,
    request: Request,
    session: Session = Depends(get_session),
    user: Optional[User] = Depends(get_current_user_optional),
) -> StreamingResponse:
    """Trả lời theo kiểu chảy chữ: mỗi mẩu là một dòng SSE `data: {"delta": "..."}`, kết thúc bằng `{"done": true}`."""
    state = request.app.state
    settings = state.settings
    if not settings.chat_enabled:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Trợ lý chưa được bật")
    if not SESSION_ID_RE.match(body.sessionId):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Mã cuộc trò chuyện không hợp lệ")

    message = body.message.strip()
    if not message:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Chưa nhập câu hỏi")
    if len(message) > settings.chat_max_chars:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"Câu hỏi dài quá, tối đa {settings.chat_max_chars} ký tự"
        )

    # Khách 2026-11-19: lượt hỏi gắn với tài khoản (10 lượt dùng thử cả đời), nên khách chưa đăng nhập không hỏi được;
    # nếu cho hỏi theo IP thì đăng xuất ra là lách được giới hạn.
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, _limit_message(billing.ChatAllowance("guest", 0, 0)))
    ent = billing.resolve_entitlement(session, user, settings)
    tier = ent.tier
    # Khóa theo người dùng tới lúc commit câu hỏi bên dưới: không để 20 request song song cùng đếm thấy còn lượt và cùng
    # gọi Gemini bằng khóa của khách.
    billing.quota_lock(session, f"chat:user:{user.id}")
    allow = billing.chat_allowance(session, user, settings, ent)
    if allow.remaining <= 0:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, _limit_message(allow))

    turns = _history(session, body.sessionId, user, settings.chat_history_turns)
    turns.append(chat.ChatTurn(role="user", content=message))
    page_path = chat.clean_page_path(body.path)
    system_prompt = chat.build_system_prompt(settings, tier, page_path)

    # Ghi câu hỏi NGAY: hạn mức vẫn tính dù câu trả lời có lỗi giữa chừng.
    session.add(
        ChatMessage(
            session_id=body.sessionId,
            user_id=user.id,
            role="user",
            content=message,
            page_path=page_path,
            period_id=allow.period_id,
        )
    )
    session.commit()

    engine = state.engine
    session_id, user_id = body.sessionId, user.id

    def events() -> Iterator[str]:
        bot = chat.make_chat(settings)
        pieces: list[str] = []
        try:
            for piece in bot.stream(system_prompt, turns):
                pieces.append(piece)
                yield f"data: {json.dumps({'delta': piece}, ensure_ascii=False)}\n\n"
        except chat.ChatError as e:
            log.warning("Trợ lý lỗi: %s", e)
            yield f"data: {json.dumps({'error': 'Trợ lý đang bận, bạn thử lại sau một chút nhé.'}, ensure_ascii=False)}\n\n"
        except Exception:  # noqa: BLE001 - không để lỗi lạ làm treo kết nối SSE
            log.exception("Trợ lý lỗi ngoài dự kiến")
            yield f"data: {json.dumps({'error': 'Có lỗi xảy ra, bạn thử lại nhé.'}, ensure_ascii=False)}\n\n"

        answer = "".join(pieces).strip()
        if answer:
            # Phiên CSDL của request đã đóng trước khi phần thân này chạy -> mở phiên riêng.
            with Session(engine) as own:
                usage = getattr(bot, "usage", None)
                own.add(
                    ChatMessage(
                        session_id=session_id,
                        user_id=user_id,
                        role="model",
                        content=answer,
                        tokens_in=getattr(usage, "tokens_in", None),
                        tokens_out=getattr(usage, "tokens_out", None),
                    )
                )
                own.commit()
        yield f"data: {json.dumps({'done': True}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        # Tắt đệm ở proxy (Caddy) để chữ chảy ra ngay thay vì dồn một cục.
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )

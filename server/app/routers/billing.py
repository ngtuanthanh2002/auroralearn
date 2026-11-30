"""Gói cước và thanh toán PayOS.

Webhook `POST /api/billing/payos/webhook` KHÔNG yêu cầu đăng nhập (PayOS gọi trực tiếp) nhưng mọi
gói tin đều phải qua kiểm tra chữ ký HMAC bằng checksum key, và số tiền phải khớp với đơn đã lưu
thì mới kích hoạt gói.

PayOS gọi thử URL này ngay khi đăng ký webhook, với mã đơn không có trong hệ thống -> vẫn phải trả
HTTP 200, nếu không PayOS từ chối đăng ký.
"""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.auth import get_current_user, require_admin
from app.db import get_session
from app.models import Payment, PlanPeriod, Subscription, User, iso_utc, utcnow
from app.schemas import CheckoutIn, ConfirmWebhookIn, GrantPlanIn, RemindersIn
from app.services import billing, payos
from app.services.classes import find_user_by_email
from app.services.email_templates import payment_receipt

router = APIRouter(prefix="/billing", tags=["billing"])


def payment_to_dict(p: Payment) -> dict:
    return {
        "id": p.id,
        "orderCode": p.order_code,
        "planCode": p.plan_code,
        "amount": p.amount,
        "status": p.status,
        "checkoutUrl": p.checkout_url,
        "createdAt": iso_utc(p.created_at),
        "paidAt": iso_utc(p.paid_at),
    }


def subscription_to_dict(sub: Optional[Subscription]) -> Optional[dict]:
    if sub is None:
        return None
    return {
        "planCode": sub.plan_code,
        "source": sub.source,
        "startedAt": iso_utc(sub.started_at),
        "expiresAt": iso_utc(sub.expires_at),
    }


@router.get("/plans")
def list_plans(request: Request) -> list[dict]:
    """Bảng giá, xem được khi chưa đăng nhập.

    Chưa cấu hình PayOS thì mọi gói đều `purchasable=false`: web hiện "sắp mở" thay vì để người dùng
    bấm mua rồi nhận thông báo lỗi kỹ thuật.
    """
    settings = request.app.state.settings
    plans = []
    for plan in billing.plan_catalog(settings):
        data = billing.plan_to_dict(plan)
        if not settings.payos_enabled:
            data["purchasable"] = False
        plans.append(data)
    return plans


@router.get("/me")
def my_billing(
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    settings = request.app.state.settings
    ent = billing.resolve_entitlement(session, user, settings)
    sub = session.exec(select(Subscription).where(Subscription.user_id == user.id)).first()
    # Các kỳ chưa hết hạn (kể cả kỳ Premium đã mua nối đuôi, chưa bắt đầu), để người dùng thấy mình còn gì.
    now = utcnow()
    periods = session.exec(
        select(PlanPeriod)
        .where(PlanPeriod.user_id == user.id, PlanPeriod.ends_at > now)
        .order_by(PlanPeriod.starts_at)  # type: ignore[arg-type]
    ).all()
    return {
        "entitlement": billing.entitlement_to_dict(ent),
        "usage": billing.usage_snapshot(session, user, settings, ent),
        "periods": [billing.period_to_dict(p, billing.period_uploads_used(session, p.id)) for p in periods],
        "subscription": subscription_to_dict(sub),
        "payosEnabled": settings.payos_enabled,
        "practiceReminders": user.practice_reminders,
    }


@router.put("/reminders")
def set_reminders(
    body: RemindersIn,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    """Bật / tắt email nhắc luyện tập (quyền lợi Premium)."""
    user.practice_reminders = body.enabled
    session.add(user)
    session.commit()
    return {"practiceReminders": user.practice_reminders}


def _require_purchasable_plan(settings, plan_code: str) -> billing.Plan:
    plan = billing.get_plan(settings, plan_code)
    if plan is None or not plan.purchasable:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Gói không hợp lệ hoặc không bán trực tiếp")
    return plan


@router.post("/checkout", status_code=status.HTTP_201_CREATED)
def create_checkout(
    body: CheckoutIn,
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    settings = request.app.state.settings
    plan = _require_purchasable_plan(settings, body.planCode)
    try:
        client = payos.make_client(settings)
    except payos.PayOSNotConfigured as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from e

    description = settings.payos_description[: settings.payos_description_max_len]
    web = settings.web_base_url.rstrip("/")
    order_code = payos.new_order_code()
    payment = Payment(
        order_code=order_code,
        user_id=user.id,
        plan_code=plan.code,
        amount=plan.price,
        description=description,
    )
    session.add(payment)
    try:
        # Ghi đơn TRƯỚC khi gọi PayOS: nếu gọi xong mà chưa kịp lưu thì webhook báo về sẽ không
        # tìm thấy đơn và tiền của khách bị treo.
        session.flush()
    except IntegrityError as e:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Trùng mã đơn, thử lại") from e

    expired_at = int(utcnow().timestamp()) + settings.payos_expire_sec if settings.payos_expire_sec else None
    try:
        link = client.create_payment_link(
            order_code=order_code,
            amount=plan.price,
            description=description,
            return_url=f"{web}/billing/result",
            cancel_url=f"{web}/billing/result",
            buyer_email=user.email,
            expired_at=expired_at,
        )
    except payos.PayOSError as e:
        session.rollback()
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Không tạo được link thanh toán: {e}") from e

    payment.checkout_url = link.checkout_url
    payment.payment_link_id = link.payment_link_id
    payment.raw = link.raw
    payment.updated_at = utcnow()
    session.add(payment)
    session.commit()
    session.refresh(payment)
    return payment_to_dict(payment)


@router.get("/payments")
def list_payments(
    limit: int = Query(50, ge=1, le=200),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> list[dict]:
    rows = session.exec(
        select(Payment)
        .where(Payment.user_id == user.id)
        .order_by(Payment.created_at.desc())  # type: ignore[attr-defined]
        .limit(limit)
    ).all()
    return [payment_to_dict(p) for p in rows]


def _get_payment(session: Session, order_code: int, user: User) -> Payment:
    payment = session.exec(select(Payment).where(Payment.order_code == order_code)).first()
    if payment is None or (payment.user_id != user.id and not user.is_admin):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy đơn thanh toán")
    return payment


def _claim(session: Session, payment: Payment, **values: Any) -> bool:
    """Đổi trạng thái đơn CHỈ KHI đơn chưa ở trạng thái "paid", trong một câu UPDATE có điều kiện.

    Trả True nếu request này là request đổi được. Webhook và trang kết quả (hỏi lại PayOS) có thể cùng chạy cho một đơn;
    trước 2026-09-21 cả hai cùng đọc thấy "pending" trên object trong bộ nhớ, cùng kích hoạt gói nên gói bị cộng dồn hai
    lần (12 tháng thành 24) và gửi hai biên nhận. Trên Postgres câu UPDATE thứ hai phải chờ câu thứ nhất commit rồi đánh
    giá lại điều kiện, nên chỉ đúng một request thắng.
    """
    result = session.execute(
        update(Payment)
        .where(Payment.id == payment.id, Payment.status != "paid")  # type: ignore[arg-type]
        .values(**values)
        .execution_options(synchronize_session=False)
    )
    session.refresh(payment)
    return result.rowcount == 1


def _apply_paid(session: Session, payment: Payment, request: Request, data: dict[str, Any]) -> None:
    """Đánh dấu đã trả tiền, kích hoạt gói và gửi biên nhận. Gọi được nhiều lần và gọi đồng thời, chỉ tác dụng một lần."""
    settings = request.app.state.settings
    now = utcnow()
    plan = billing.get_plan(settings, payment.plan_code)
    if plan is None:
        _claim(session, payment, status="failed", raw=data, updated_at=now)
        return
    claimed = _claim(
        session,
        payment,
        status="paid",
        paid_at=now,
        reference=str(data.get("reference") or "") or None,
        raw=data,
        updated_at=now,
    )
    if not claimed:
        return
    period = billing.activate_plan(session, payment.user_id, plan, source="payos", payment_id=payment.id, now=now)
    buyer = session.get(User, payment.user_id)
    if buyer is not None:
        request.app.state.email.enqueue(
            payment_receipt(
                buyer.email,
                plan.name,
                payment.amount,
                payment.order_code,
                period.ends_at,
                f"{settings.web_base_url.rstrip('/')}/library",
            )
        )


# Trạng thái PayOS -> trạng thái trong CSDL của mình.
_STATUS_MAP = {"PAID": "paid", "CANCELLED": "cancelled", "EXPIRED": "expired", "PENDING": "pending"}


@router.get("/payments/{order_code}")
def get_payment(
    order_code: int,
    request: Request,
    sync: bool = Query(True, description="Hỏi lại PayOS trạng thái mới nhất"),
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    """Tra cứu đơn. Mặc định hỏi lại PayOS để không phụ thuộc hoàn toàn vào webhook.

    Cần thiết vì webhook có thể trượt (server đang khởi động lại, mạng lỗi) và vì người dùng quay
    về trang kết quả ngay sau khi trả tiền.
    """
    settings = request.app.state.settings
    payment = _get_payment(session, order_code, user)
    if sync and payment.status == "pending" and settings.payos_enabled:
        try:
            data = payos.make_client(settings).get_payment_link(order_code)
        except payos.PayOSError:
            data = None  # PayOS lỗi thì trả trạng thái đang lưu, không làm hỏng trang kết quả
        if data is not None:
            mapped = _STATUS_MAP.get(str(data.get("status", "")).upper())
            try:
                amount_paid = int(data.get("amountPaid"))  # type: ignore[arg-type]
            except (TypeError, ValueError):
                amount_paid = -1
            if mapped == "paid" and amount_paid < payment.amount:
                # Giống webhook: chưa thấy đủ tiền thì không kích hoạt (trước đây nhánh này không kiểm số tiền).
                # `amountPaid` có trong kiểu PaymentLink của SDK chính thức payos-lib-python.
                pass
            elif mapped == "paid":
                _apply_paid(session, payment, request, data)
                session.commit()
                session.refresh(payment)
            elif mapped and mapped != payment.status:
                payment.status = mapped
                payment.raw = data
                payment.updated_at = utcnow()
                session.add(payment)
                session.commit()
                session.refresh(payment)
    return payment_to_dict(payment)


@router.post("/payments/{order_code}/cancel")
def cancel_payment(
    order_code: int,
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    settings = request.app.state.settings
    payment = _get_payment(session, order_code, user)
    if payment.status == "paid":
        raise HTTPException(status.HTTP_409_CONFLICT, "Đơn đã thanh toán, không hủy được")
    if settings.payos_enabled and payment.status == "pending":
        try:
            payos.make_client(settings).cancel_payment_link(order_code, "Người dùng hủy")
        except payos.PayOSError:
            pass  # PayOS có thể đã hủy/hết hạn sẵn; vẫn đánh dấu hủy ở phía mình
    payment.status = "cancelled"
    payment.updated_at = utcnow()
    session.add(payment)
    session.commit()
    session.refresh(payment)
    return payment_to_dict(payment)


@router.post("/payos/webhook")
def payos_webhook(
    body: dict[str, Any],
    request: Request,
    session: Session = Depends(get_session),
) -> dict:
    """PayOS gọi khi có biến động. Luôn trả 200 nếu chữ ký hợp lệ, kể cả gói tin thử."""
    settings = request.app.state.settings
    if not settings.payos_enabled:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Chưa cấu hình PayOS")
    try:
        data = payos.verify_webhook(body, settings.payos_checksum_key or "")
    except payos.PayOSError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from e

    try:
        order_code = int(data.get("orderCode"))  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return {"success": True}

    payment = session.exec(select(Payment).where(Payment.order_code == order_code)).first()
    if payment is None:
        # Gói tin thử của PayOS lúc đăng ký webhook, hoặc đơn của hệ thống khác dùng chung kênh.
        return {"success": True}

    # Chỉ tin phần `data` ĐÃ KÝ. `body["success"]` nằm ngoài chữ ký (kiểu Webhook của SDK chính thức: `success` là
    # trường tùy chọn ở ngoài, `data.code` là trường bắt buộc bên trong).
    paid = str(data.get("code", "")) == payos.SUCCESS_CODE
    if paid and payment.status == "paid":
        return {"success": True}  # PayOS gửi lại: đã xử lý rồi, không để gói tin sau đổi đơn đã trả thành "failed"
    if paid:
        try:
            amount = int(data.get("amount"))  # type: ignore[arg-type]
        except (TypeError, ValueError):
            amount = -1
        if amount != payment.amount:
            # Số tiền không khớp: không kích hoạt gói, giữ lại nguyên văn để đối soát tay.
            payment.status = "failed"
            payment.raw = data
            payment.updated_at = utcnow()
            session.add(payment)
            session.commit()
            return {"success": True}
        _apply_paid(session, payment, request, data)
        session.commit()
    return {"success": True}


@router.post("/payos/confirm-webhook")
def confirm_webhook(
    body: ConfirmWebhookIn,
    request: Request,
    _: User = Depends(require_admin),
) -> dict:
    """Đăng ký URL webhook với PayOS (admin chạy một lần sau khi deploy)."""
    settings = request.app.state.settings
    try:
        data = payos.make_client(settings).confirm_webhook(body.webhookUrl)
    except payos.PayOSNotConfigured as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from e
    except payos.PayOSError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from e
    return {"ok": True, "data": data}


@router.post("/grant")
def grant_plan(
    body: GrantPlanIn,
    request: Request,
    session: Session = Depends(get_session),
    _: User = Depends(require_admin),
) -> dict:
    """Admin cấp gói (Premium hoặc Pay-per-song) bằng tay. Dùng cho đền bù hoặc tài khoản dùng thử, có ghi `source`."""
    settings = request.app.state.settings
    plan = _require_purchasable_plan(settings, body.planCode)
    target = find_user_by_email(session, body.email)
    period = billing.activate_plan(session, target.id, plan, source="manual")
    session.commit()
    session.refresh(period)
    sub = session.exec(select(Subscription).where(Subscription.user_id == target.id)).first()
    return {
        "email": target.email,
        "period": billing.period_to_dict(period, 0),
        "subscription": subscription_to_dict(sub),
    }

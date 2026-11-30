import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.db import get_session
from app.models import User, iso_utc
from app.schemas import ChangePasswordIn, ForgotPasswordIn, GoogleLoginIn, LoginIn, RegisterIn, ResetPasswordIn, TokenIn
from app.services import auth_tokens, google_auth, rate_limit
from app.services.email_templates import password_reset, verify_email

router = APIRouter(prefix="/auth", tags=["auth"])


def user_to_dict(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "isAdmin": user.is_admin,
        "emailVerified": user.email_verified,
        "nickname": user.nickname,
        "googleLinked": user.google_sub is not None,
        "createdAt": iso_utc(user.created_at),
    }


def _send_verify_email(request: Request, session: Session, user: User) -> None:
    """Phát token xác minh và bỏ thư vào hàng đợi. Không commit, không chờ Brevo."""
    settings = request.app.state.settings
    raw = auth_tokens.issue(session, user, "verify", timedelta(hours=settings.email_verify_ttl_hours))
    request.app.state.email.enqueue(
        verify_email(user.email, auth_tokens.verify_url(settings, raw), settings.email_verify_ttl_hours)
    )


def _token_response(user: User, request: Request) -> dict:
    return {
        "accessToken": create_access_token(user.id, request.app.state.settings, user.token_version),
        "tokenType": "bearer",
        "user": user_to_dict(user),
    }


def _too_many(retry_after_sec: int, message: str) -> HTTPException:
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        message,
        headers={"Retry-After": str(max(1, retry_after_sec))},
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, request: Request, session: Session = Depends(get_session)) -> dict:
    settings = request.app.state.settings
    ip = rate_limit.client_ip(request)
    blocked = rate_limit.register_blocked(session, settings, ip)
    if blocked is not None:
        raise _too_many(blocked, "Đăng ký quá nhiều lần từ địa chỉ này, vui lòng thử lại sau.")
    if session.exec(select(User).where(User.email == body.email)).first() is not None:
        rate_limit.record(session, "register", body.email, ip, success=False)
        raise HTTPException(status.HTTP_409_CONFLICT, "Email đã được đăng ký")
    user = User(email=body.email, password_hash=hash_password(body.password))
    session.add(user)
    rate_limit.record(session, "register", body.email, ip, success=True, commit=False)
    session.flush()  # cần user.id để phát token xác minh
    _send_verify_email(request, session, user)
    session.commit()
    session.refresh(user)
    return _token_response(user, request)


@router.post("/login")
def login(body: LoginIn, request: Request, session: Session = Depends(get_session)) -> dict:
    settings = request.app.state.settings
    ip = rate_limit.client_ip(request)
    blocked = rate_limit.login_blocked(session, settings, body.email, ip)
    if blocked is not None:
        minutes = (blocked + 59) // 60
        raise _too_many(blocked, f"Đăng nhập sai quá nhiều lần, vui lòng thử lại sau khoảng {minutes} phút.")
    user = session.exec(select(User).where(User.email == body.email)).first()
    if user is None or not verify_password(body.password, user.password_hash):
        rate_limit.record(session, "login", body.email, ip, success=False)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sai email hoặc mật khẩu")
    rate_limit.record(session, "login", body.email, ip, success=True)
    return _token_response(user, request)


@router.get("/google/config")
def google_config(request: Request) -> dict:
    """Client ID là thông tin công khai. Lấy từ máy chủ để bật tắt nút Google chỉ cần sửa `.env` VPS, không phải build lại web."""
    return {"clientId": request.app.state.settings.google_client_id or None}


@router.post("/google")
def google_login(body: GoogleLoginIn, request: Request, session: Session = Depends(get_session)) -> dict:
    """Đăng nhập hoặc tạo tài khoản bằng Google; email đã có tài khoản thì liên kết vào đúng tài khoản đó.

    Tìm theo `sub` trước (Google khuyên), không thấy mới tìm theo email. Mã lỗi 400 chứ không phải 401 vì web coi 401 là phiên hết hạn.
    """
    settings = request.app.state.settings
    if not settings.google_client_id:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Đăng nhập Google chưa được bật")
    try:
        identity = google_auth.verify_id_token(body.credential, settings.google_client_id, settings.google_jwks_url)
    except google_auth.GoogleUnavailableError:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Chưa kết nối được tới Google, vui lòng thử lại")
    except google_auth.GoogleTokenError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Không xác thực được tài khoản Google")
    if not identity.email_verified:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Email của tài khoản Google này chưa được xác minh")

    user = session.exec(select(User).where(User.google_sub == identity.sub)).first()
    if user is None:
        user = session.exec(select(User).where(User.email == identity.email)).first()
        if user is None:
            # Chưa có mật khẩu dùng được; muốn đăng nhập bằng mật khẩu thì dùng "Quên mật khẩu".
            user = User(email=identity.email, password_hash=hash_password(secrets.token_urlsafe(32)), google_sub=identity.sub, email_verified=True)
        elif user.google_sub is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, "Email này đã liên kết với một tài khoản Google khác")
        else:
            user.google_sub = identity.sub
            if not user.email_verified and not user.is_admin:
                # Email chưa xác minh: có thể người khác đăng ký trước bằng email này. Thu hồi mật khẩu và mọi phiên cũ
                # để họ không còn vào được tài khoản sau khi chủ thật của email đăng nhập bằng Google.
                user.password_hash = hash_password(secrets.token_urlsafe(32))
                user.token_version += 1
            user.email_verified = True
        session.add(user)
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
            raise HTTPException(status.HTTP_409_CONFLICT, "Tài khoản đang được tạo ở nơi khác, vui lòng thử lại")
        session.refresh(user)
    return _token_response(user, request)


@router.post("/change-password")
def change_password(
    body: ChangePasswordIn,
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    """Đổi mật khẩu và vô hiệu hóa mọi token cũ (tăng token_version); trả token mới cho thiết bị hiện tại."""
    if not verify_password(body.currentPassword, user.password_hash):
        # 400 chứ không phải 401: token vẫn hợp lệ, chỉ ô mật khẩu cũ gõ sai. Web coi 401 là phiên hết hạn và đăng
        # xuất ngay, nên trả 401 ở đây làm người dùng gõ nhầm một lần là bị đá ra trang đăng nhập.
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Mật khẩu hiện tại không đúng")
    if body.newPassword == body.currentPassword:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Mật khẩu mới phải khác mật khẩu cũ")
    user.password_hash = hash_password(body.newPassword)
    user.token_version += 1
    session.add(user)
    session.commit()
    session.refresh(user)
    return _token_response(user, request)


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(
    body: ForgotPasswordIn,
    request: Request,
    session: Session = Depends(get_session),
) -> dict:
    """Gửi liên kết đặt lại mật khẩu.

    LUÔN trả về cùng một câu trả lời dù email có tồn tại hay không: nếu báo "email không tồn tại"
    thì ai cũng dò được danh sách người dùng của hệ thống.
    """
    settings = request.app.state.settings
    ip = rate_limit.client_ip(request)
    blocked = rate_limit.ip_blocked(
        session, "forgot", ip, max_count=settings.forgot_max_per_ip, window_minutes=settings.forgot_window_minutes
    )
    if blocked is not None:
        raise _too_many(blocked, "Bạn yêu cầu đặt lại mật khẩu quá nhiều lần, thử lại sau.")
    rate_limit.record(session, "forgot", body.email, ip, success=True, commit=False)

    user = session.exec(select(User).where(User.email == body.email)).first()
    if user is not None:
        raw = auth_tokens.issue(
            session, user, "reset", timedelta(minutes=settings.password_reset_ttl_minutes)
        )
        request.app.state.email.enqueue(
            password_reset(
                user.email, auth_tokens.reset_url(settings, raw), settings.password_reset_ttl_minutes
            )
        )
    session.commit()
    return {"ok": True, "message": "Nếu email có trong hệ thống, liên kết đặt lại đã được gửi tới hộp thư."}


@router.post("/reset-password")
def reset_password(body: ResetPasswordIn, request: Request, session: Session = Depends(get_session)) -> dict:
    user = auth_tokens.consume(session, "reset", body.token)
    if user is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "Liên kết không hợp lệ, đã dùng rồi hoặc đã hết hạn. Hãy yêu cầu lại."
        )
    user.password_hash = hash_password(body.newPassword)
    # Đổi mật khẩu = đăng xuất mọi thiết bị cũ (JWT không thu hồi được từng cái).
    user.token_version += 1
    # Đặt lại được mật khẩu nghĩa là người đó đọc được hộp thư -> coi như email đã xác minh.
    user.email_verified = True
    session.add(user)
    session.commit()
    session.refresh(user)
    return _token_response(user, request)


@router.post("/send-verification", status_code=status.HTTP_202_ACCEPTED)
def send_verification(
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    if user.email_verified:
        return {"ok": True, "message": "Email đã được xác minh."}
    _send_verify_email(request, session, user)
    session.commit()
    return {"ok": True, "message": "Đã gửi lại liên kết xác minh tới hộp thư của bạn."}


@router.post("/verify-email")
def verify_email_endpoint(body: TokenIn, session: Session = Depends(get_session)) -> dict:
    user = auth_tokens.consume(session, "verify", body.token)
    if user is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "Liên kết không hợp lệ, đã dùng rồi hoặc đã hết hạn. Hãy yêu cầu gửi lại."
        )
    user.email_verified = True
    session.add(user)
    session.commit()
    return {"ok": True, "email": user.email}


@router.get("/me")
def me(user: User = Depends(get_current_user)) -> dict:
    return user_to_dict(user)

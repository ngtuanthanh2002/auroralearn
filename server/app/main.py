"""Điểm vào FastAPI. Chạy: `uvicorn app.main:app --reload` trong thư mục server/."""

from __future__ import annotations

import json
import logging
import threading
from contextlib import asynccontextmanager
from functools import partial
from typing import Callable, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import ValidationError
from sqlmodel import Session, select

from app.auth import hash_password
from app.config import DEV_JWT_SECRET, Settings, get_settings
from app.db import init_db, make_engine
from app.models import SongRecord, User
from app.routers import admin, auth, billing, chat, classes, feedback, game, health, jobs, lessons, me, orgs, sessions, songs
from app.services.audio_probe import probe_duration
from app.services.dispatcher import Dispatcher, JobContext, JobWorker, make_dispatcher
from app.services.email import EmailQueue, Sender, make_email_queue
from app.services.reminders import ReminderLoop
from app.services import game as game_service
from app.services.songs import apply_song, new_record
from app.services.storage import Storage, make_storage
from app.song_schema import Song


def ensure_admin(engine, settings: Settings) -> None:
    """Tạo tài khoản admin từ ADMIN_EMAIL + ADMIN_PASSWORD và từ danh sách ADMIN_ACCOUNTS.

    KHÔNG nâng quyền tài khoản đã tồn tại trừ khi `ADMIN_PROMOTE_EXISTING=true`: nếu người lạ đăng ký
    trước bằng email đó thì lần khởi động sau họ sẽ thành admin.

    Tài khoản tạo ở đây được đánh dấu đã xác minh email (không gửi thư xác minh tới địa chỉ nội bộ),
    và KHÔNG bị ràng buộc độ dài mật khẩu của form đăng ký: mật khẩu do người vận hành tự chịu.
    """
    accounts: list[tuple[str, str]] = []
    if settings.admin_email and settings.admin_password:
        accounts.append((settings.admin_email.strip().lower(), settings.admin_password))
    accounts.extend(settings.admin_account_pairs)
    if not accounts:
        return
    with Session(engine) as s:
        for email, password in accounts:
            user = s.exec(select(User).where(User.email == email)).first()
            if user is None:
                s.add(
                    User(
                        email=email,
                        password_hash=hash_password(password),
                        is_admin=True,
                        email_verified=True,
                    )
                )
            elif not user.is_admin and settings.admin_promote_existing:
                user.is_admin = True
                s.add(user)
        s.commit()


def ensure_demo_songs(engine, settings: Settings) -> None:
    """Nạp bài demo (file `server/seed/demo-songs.json`) vào CSDL, để công khai, chủ sở hữu là admin.

    Bài demo hiển thị ở web lấy từ `web/src/lib/song/demoSongs.ts`; file JSON này do
    `npm run export-demo` sinh ra từ chính nguồn đó. Bài demo PHẢI có trong CSDL thì buổi tập với bài
    demo mới lưu được (`PracticeSession.song_id` là khóa ngoại tới bảng bài hát).
    """
    if not settings.seed_demo_songs or not settings.demo_songs_file.is_file():
        return
    try:
        songs = json.loads(settings.demo_songs_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return
    with Session(engine) as s:
        admin = s.exec(select(User).where(User.is_admin == True).order_by(User.id)).first()  # noqa: E712
        if admin is None:
            return  # chưa có admin (chưa cấu hình ADMIN_EMAIL) thì chưa nạp
        for data in songs:
            try:
                song = Song.model_validate(data)
            except ValidationError:
                continue
            record = s.get(SongRecord, song.id)
            if record is None:
                s.add(new_record(song, admin.id, is_public=True))
            elif record.source == "demo" and record.data != data:
                apply_song(record, song)  # bài demo đổi nội dung -> cập nhật, giữ nguyên id
                record.is_public = True
                s.add(record)
        s.commit()


def ensure_game_song(engine) -> None:
    """Bản ghi bài của mini game (bảng điểm có khóa ngoại tới bảng bài hát). Riêng tư, ẩn khỏi mọi danh sách bài."""
    with Session(engine) as s:
        if s.get(SongRecord, game_service.GAME_SONG_ID) is not None:
            return
        admin = s.exec(select(User).where(User.is_admin == True).order_by(User.id)).first()  # noqa: E712
        if admin is None:
            return  # chưa có admin thì chưa tạo, giống bài demo
        s.add(new_record(Song.model_validate(game_service.build_song_data()), admin.id))
        s.commit()


def setup_logging(settings: Settings) -> None:
    """Cho log của chính dự án (logger `pianoai.*`) hiện ra ở đầu ra chuẩn của container.

    Uvicorn chỉ cấu hình logger của nó. Không làm bước này thì `logger.info` của mình rơi vào hư
    không (không handler nào nhận) và chỉ WARNING trở lên mới hiện qua handler dự phòng của Python,
    nên "gửi thư thành công" không bao giờ nhìn thấy còn "gửi thư hỏng" thì thiếu ngữ cảnh.
    """
    logger = logging.getLogger("pianoai")
    if logger.handlers:  # gọi lại (nhiều lần tạo app trong test) thì không thêm handler trùng
        return
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(settings.log_level.upper())
    logger.propagate = False


def check_production_secrets(settings: Settings) -> None:
    """Chạy production với khóa ký JWT mặc định = ai cũng tự ký được token admin -> dừng ngay khi khởi động."""
    if settings.environment == "production" and settings.jwt_secret == DEV_JWT_SECRET:
        raise RuntimeError(
            "ENVIRONMENT=production nhưng JWT_SECRET vẫn là khóa mặc định của bản dev. "
            "Đặt JWT_SECRET (chuỗi ngẫu nhiên >= 32 ký tự) trong server/.env rồi chạy lại."
        )


def create_app(
    settings: Optional[Settings] = None,
    *,
    dispatcher: Optional[Dispatcher] = None,
    storage: Optional[Storage] = None,
    probe: Optional[Callable] = None,
    email_sender: Optional[Sender] = None,
) -> FastAPI:
    settings = settings or get_settings()
    setup_logging(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        check_production_secrets(settings)
        engine = make_engine(settings)
        init_db(engine, settings)
        ensure_admin(engine, settings)
        ensure_demo_songs(engine, settings)
        ensure_game_song(engine)
        store =storage or make_storage(settings)
        disp = dispatcher or make_dispatcher(settings)
        ctx = JobContext(engine=engine, storage=store, settings=settings, stop_event=threading.Event())
        worker = JobWorker(ctx, disp)
        worker.recover_on_start()
        emails: EmailQueue = make_email_queue(settings, email_sender)
        emails.start()
        app.state.settings = settings
        app.state.engine = engine
        app.state.storage = store
        app.state.dispatcher = disp
        app.state.worker = worker
        app.state.email = emails
        app.state.probe_duration = probe or partial(probe_duration, ffprobe=settings.ffprobe_path)
        reminders = ReminderLoop(engine, settings, emails)
        if settings.worker_enabled:
            worker.start()
            if settings.practice_reminder_enabled:
                reminders.start()
        try:
            yield
        finally:
            reminders.stop()
            worker.stop()
            emails.stop()
            engine.dispose()

    app = FastAPI(title="PianoAI API", version="0.1.0", lifespan=lifespan)
    # Nén phản hồi: Song JSON là văn bản lặp nhiều, đo trên bài thật 146 KB -> 14 KB (gấp 10 lần).
    # Khách báo 2026-09-20: trang Học bài đứng ở ô xám vì tải dữ liệu bài quá lâu trên mạng chậm.
    # Thêm TRƯỚC CORS để CORSMiddleware nằm ngoài cùng (phản hồi lỗi vẫn có header CORS).
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
        # Trình duyệt chỉ cho JS đọc header ngoài danh sách an toàn khi được khai ở đây (phân trang thư viện).
        expose_headers=["X-Total-Count"],
    )
    for r in (
        health.router,
        auth.router,
        songs.router,
        jobs.router,
        sessions.router,
        me.router,
        billing.router,
        chat.router,
        feedback.router,
        orgs.router,
        classes.router,
        admin.router,
        game.router,
        lessons.router,
    ):
        app.include_router(r, prefix="/api")
    return app


app = create_app()

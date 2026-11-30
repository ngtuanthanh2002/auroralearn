"""Cấu hình đọc từ biến môi trường / file `server/.env` bằng pydantic-settings 2.15.0.

Không dùng env_prefix: tên biến môi trường = tên field (không phân biệt hoa thường),
ví dụ `jwt_secret` <- `JWT_SECRET`, `kaggle_username` <- `KAGGLE_USERNAME`.
Kiểu list/dict đọc từ chuỗi JSON, ví dụ CORS_ORIGINS='["http://localhost:3000"]'.
"""

from __future__ import annotations

from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import Literal, Optional

from pydantic_settings import BaseSettings, SettingsConfigDict

SERVER_DIR = Path(__file__).resolve().parents[1]
REPO_DIR = SERVER_DIR.parent

# Khóa ký JWT dùng cho dev/test. Chạy production với khóa này = ai cũng tự ký được token admin.
DEV_JWT_SECRET = "dev-only-secret-change-me-please-32-bytes-min"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(SERVER_DIR / ".env"), extra="ignore")

    # --- Lưu trữ ---
    data_dir: Path = SERVER_DIR / "data"
    # Để trống -> sqlite:///<data_dir>/pianoai.sqlite3.
    # Supabase (VPS không có IPv6): dùng Session pooler, dạng
    # postgresql+psycopg://postgres.<project-ref>:<password>@<pooler-host>:5432/postgres
    database_url: Optional[str] = None
    # true: tạo bảng bằng SQLModel.metadata.create_all khi khởi động (dev/test).
    # false: production dùng Alembic (`alembic upgrade head`) - xem server/migrations.
    auto_create_tables: bool = True

    # "local": thư mục data_dir/files. "s3": Supabase Storage qua API tương thích S3.
    storage_backend: Literal["local", "s3"] = "local"
    # Supabase: https://<project-ref>.storage.supabase.co/storage/v1/s3
    s3_endpoint_url: Optional[str] = None
    s3_region: Optional[str] = None
    s3_bucket: Optional[str] = None
    s3_access_key_id: Optional[str] = None
    s3_secret_access_key: Optional[str] = None

    # "production": bắt buộc đặt JWT_SECRET riêng (app.main._check_production_secrets).
    environment: Literal["development", "production"] = "development"

    # --- Auth ---
    jwt_secret: str = DEV_JWT_SECRET
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 60 * 24  # giá trị khởi điểm, cần tinh chỉnh theo yêu cầu bảo mật
    admin_email: Optional[str] = None
    admin_password: Optional[str] = None
    # Mặc định KHÔNG nâng quyền tài khoản đã tồn tại trùng ADMIN_EMAIL: nếu người lạ đăng ký trước bằng
    # email đó, bật cờ này sẽ biến tài khoản của họ thành admin. Chỉ bật khi cố ý khôi phục quyền admin.
    admin_promote_existing: bool = False

    # Giới hạn đăng nhập sai / đăng ký - giá trị khởi điểm, cần tinh chỉnh.
    login_window_minutes: int = 15
    login_max_failures_per_email: int = 5
    login_max_failures_per_ip: int = 30
    register_window_minutes: int = 60
    register_max_per_ip: int = 10
    # Phối lại bài (POST /songs/rearrange) không cần đăng nhập (editor mở được bài mẫu) nhưng chạy cả
    # pipeline phối của analyzer -> chặn theo IP. Giá trị khởi điểm, cần tinh chỉnh.
    rearrange_window_minutes: int = 60
    rearrange_max_per_ip: int = 60

    # Số nốt tối đa của một bài gửi lên (chống payload khổng lồ làm nghẽn CPU). Bài piano thường vài nghìn nốt.
    max_song_notes: int = 50000
    # Mã tham gia lớp 6 ký tự (khoảng 8,9e8 tổ hợp): chặn người dò mã, mỗi tài khoản nhập sai tối đa từng này lần / cửa sổ.
    class_join_max_failures: int = 10
    class_join_window_minutes: int = 15
    # Độ dài tối đa (giây) của một bài: nốt / hợp âm / beat cuối cùng. Chỉ chặn số nốt là chưa đủ: vài nghìn nốt với MỘT
    # nốt đặt ở giây thứ 20.000 từng bắt pipeline phối dựng lưới beat tới tận đó (đo 2026-09-21: 27 giây CPU cho một
    # request /songs/rearrange không cần đăng nhập). Bài dài nhất trên production lúc đo là 209 giây.
    max_song_duration_sec: float = 3600
    # Số bản ghi tối đa trả về cho một lần gọi danh sách.
    # Ảnh bìa bài hát: web đã thu nhỏ về 640 px trước khi gửi, mức trần này chặn ảnh gốc gửi thẳng bằng API.
    cover_max_bytes: int = 2 * 1024 * 1024
    list_default_limit: int = 100
    list_max_limit: int = 500

    cors_origins: list[str] = ["http://localhost:3000"]

    # --- Upload ---
    max_score_upload_mb: float = 10  # giá trị khởi điểm, cần tinh chỉnh
    max_audio_upload_mb: float = 50  # giá trị khởi điểm; Supabase Free giới hạn 50 MB/file
    max_audio_duration_sec: float = 600  # giá trị khởi điểm (10 phút), cần tinh chỉnh
    ffprobe_path: str = "ffprobe"
    # Đọc ảnh sheet: số trang và dung lượng mỗi ảnh (ảnh chụp điện thoại thường 2-6 MB)
    max_omr_pages: int = 10
    max_omr_image_mb: float = 15
    # Xóa file audio gốc sau khi phân tích xong (bài đã có trong CSDL). Tắt nếu cần giữ để đối chiếu.
    delete_job_input_on_success: bool = True
    delete_job_input_on_failure: bool = True

    # --- Bài demo ---
    # Nạp bài demo vào CSDL khi khởi động (cần có, vì buổi tập tham chiếu bài theo khóa ngoại).
    seed_demo_songs: bool = True
    demo_songs_file: Path = SERVER_DIR / "seed" / "demo-songs.json"

    # --- Worker / Kaggle ---
    worker_enabled: bool = True
    worker_idle_sec: float = 5.0
    kaggle_cli: str = "kaggle"
    kaggle_username: Optional[str] = None
    kaggle_kernel_slug: Optional[str] = None
    # slug dataset chứa code analyzer, dạng "<user>/<slug>" hoặc chỉ "<slug>" (tự thêm username)
    kaggle_code_dataset: Optional[str] = None
    kaggle_runner_path: Path = REPO_DIR / "kaggle" / "runner.py"
    kaggle_machine_shape: str = "NvidiaTeslaT4"
    kaggle_poll_interval_sec: float = 30.0  # giá trị khởi điểm, cần tinh chỉnh
    kaggle_dataset_ready_timeout_sec: float = 600.0  # giá trị khởi điểm, cần tinh chỉnh
    kaggle_job_timeout_sec: float = 2 * 3600.0  # giá trị khởi điểm, cần tinh chỉnh
    kaggle_cli_timeout_sec: float = 600.0  # thời gian tối đa cho 1 lệnh CLI (upload có thể lâu)
    # Lệnh hỏi trạng thái (kernel, dataset) lỗi liên tiếp bao nhiêu lần thì mới coi là job hỏng. Trước 2026-09-21 chỉ một
    # lần mạng chập chờn hay Kaggle trả 5xx là job hỏng (và vẫn trừ lượt) trong khi kernel trên Kaggle vẫn chạy tiếp.
    kaggle_status_max_errors: int = 3
    # Xóa dataset `pianoai-job-*` (chứa audio / ảnh người dùng tải lên) trên Kaggle khi job kết thúc.
    kaggle_delete_job_datasets: bool = True

    # --- Gói cước & thanh toán PayOS ---
    # Giá do khách chốt 2026-09-15 và xác nhận lại 2026-10-24 (đồng). Đổi giá thì đổi ở đây, không rải rác trong code.
    price_premium_1m: int = 69_000
    price_premium_6m: int = 379_000
    price_premium_12m: int = 719_000
    # Education: khách chốt lại 2026-10-24 là 1.390.000 đồng MỖI THÁNG (trước đó 10.090.000 một kì).
    price_education_monthly: int = 1_390_000

    # Pay-per-song (khách chốt 2026-11-19): 29.000 đồng, 2 bài, dùng trong 1 tháng.
    price_song_pack: int = 29_000
    song_pack_uploads: int = 2

    # Hạn mức theo gói (file "AURORA_Cac_goi_dich_vu_cap_nhat.docx" khách gửi 2026-11-19). "Lượt tải bài" = một lần
    # phân tích bằng AI (file âm thanh hoặc ảnh sheet) xử lý THÀNH CÔNG; nhập MIDI/MusicXML không tính lượt.
    # Premium tính TỔNG theo kỳ, không cấp lại hằng tháng.
    free_audio_jobs: int = 0  # Free chỉ luyện bài có sẵn trong thư viện
    premium_1m_uploads: int = 15
    premium_1m_chat: int = 100
    premium_6m_uploads: int = 100
    premium_6m_chat: int = 650
    premium_12m_uploads: int = 250
    premium_12m_chat: int = 1300
    # Trần chống lạm dụng số bài trong thư viện riêng (khách không đặt giới hạn này; chỉ để một tài khoản không nhập
    # vô hạn file MIDI). Không hiện trên bảng giá.
    max_songs_per_user: int = 1000

    # PayOS (https://payos.vn/docs/api/). Ba khóa lấy trong bảng điều khiển PayOS của khách,
    # CHỈ đặt trong server/.env trên VPS, không bao giờ commit.
    payos_client_id: Optional[str] = None
    payos_api_key: Optional[str] = None
    payos_checksum_key: Optional[str] = None
    payos_base_url: str = "https://api-merchant.payos.vn"
    payos_timeout_sec: float = 20.0
    # Nội dung chuyển khoản. Tài liệu API PayOS ghi giới hạn rất ngắn cho tài khoản chưa liên kết
    # [CẦN VERIFY với tài khoản thật của khách] -> mặc định để 6 ký tự cho an toàn, tự cắt bớt.
    payos_description: str = "AURORA"
    payos_description_max_len: int = 9
    # Link thanh toán hết hạn sau bao lâu (giây). 0 = không đặt hạn.
    payos_expire_sec: int = 15 * 60
    # Gốc URL của web để PayOS chuyển người dùng về sau khi trả tiền.
    web_base_url: str = "http://localhost:3000"

    # --- Lớp học (B2B) ---
    # Số lớp tối đa một giáo viên tạo được, và số học sinh tối đa một lớp. 0 = không giới hạn.
    max_classes_per_teacher: int = 50
    max_students_per_class: int = 200

    # --- Tài khoản admin tạo sẵn khi khởi động ---
    # Mỗi phần tử dạng "email:mat-khau" (tách ở dấu hai chấm ĐẦU TIÊN, nên mật khẩu chứa dấu hai chấm
    # vẫn đúng). Đọc từ biến môi trường dạng JSON, ví dụ:
    # ADMIN_ACCOUNTS=["admin01@aurora.local:111111","kienntn@aurora.local:111111"]
    # Tài khoản tạo theo cách này được đánh dấu đã xác minh email (không gửi thư xác minh).
    admin_accounts: list[str] = []

    # Mức log của chính dự án (logger `pianoai.*`). Uvicorn không cấu hình logger ngoài của nó,
    # nên không đặt ở đây thì log INFO của mình biến mất, chỉ còn lỗi WARNING trở lên.
    log_level: str = "INFO"

    # --- Email (Brevo) ---
    # Khóa API và địa chỉ người gửi CHỈ để trong server/.env, không bao giờ vào git.
    # Thiếu khóa hoặc thiếu người gửi -> thư chỉ được ghi log, mọi tính năng khác vẫn chạy.
    brevo_api_key: Optional[str] = None
    brevo_sender_email: Optional[str] = None
    brevo_sender_name: str = "Play Aurora"
    brevo_base_url: str = "https://api.brevo.com"
    email_timeout_sec: float = 20.0
    # Gửi thư ở luồng nền: request trả về ngay, không chờ Brevo.
    email_worker_enabled: bool = True
    email_max_attempts: int = 3  # giá trị khởi điểm, cần tinh chỉnh
    email_retry_delay_sec: float = 5.0
    email_queue_max: int = 1000  # hàng đợi đầy thì bỏ thư mới và ghi log, không chặn request

    # Hạn dùng của liên kết trong thư - giá trị khởi điểm, cần tinh chỉnh.
    password_reset_ttl_minutes: int = 60
    email_verify_ttl_hours: int = 48
    # Chặn theo IP cho "quên mật khẩu" (gửi thư tốn tiền và làm phiền người khác).
    forgot_window_minutes: int = 60
    forgot_max_per_ip: int = 20
    # Báo vi phạm bản quyền (ai cũng gửi được, kể cả chưa đăng nhập) -> chặn gửi hàng loạt theo IP
    report_window_minutes: int = 60
    report_max_per_ip: int = 5
    # Đánh giá trải nghiệm sau khi chơi xong bài: mỗi IP tối đa chừng này lần trong cửa sổ (chống gửi hàng loạt
    # làm sai số liệu). Giá trị khởi điểm: một người luyện chăm cũng ít khi xong quá 30 bài mỗi ngày.
    feedback_window_minutes: int = 1440
    feedback_max_per_ip: int = 30

    # --- Trợ lý (chatbot Gemini) ---
    # Khóa API CHỈ để trong server/.env, không bao giờ vào git và KHÔNG BAO GIỜ gửi xuống trình duyệt.
    # Thiếu khóa -> API /chat trả 503 và web ẩn luôn nút trợ lý.
    # Đăng nhập Google: OAuth Client ID loại Web application (công khai, không phải bí mật). Trống thì web ẩn nút Google.
    google_client_id: Optional[str] = None
    google_jwks_url: str = "https://www.googleapis.com/oauth2/v3/certs"
    gemini_api_key: Optional[str] = None
    # Model mặc định: đo ngày 2026-09-20 trên khóa của khách (xem tools/chat-eval/README.md).
    # - Độ chính xác: gemini-3.1-flash-lite đạt 24/24 câu hỏi kiểm tra khi có sổ tay sản phẩm.
    # - Số request: khóa đang ở gói MIỄN PHÍ, gemini-3.6-flash và gemini-3.5-flash chỉ cho 5 request mỗi phút
    #   (lỗi 429 ghi rõ limit: 5), còn flash-lite chạy 24 request liên tiếp vẫn chưa bị chặn.
    # Đổi model chỉ cần đặt GEMINI_MODEL trong server/.env, không phải build lại.
    gemini_model: str = "gemini-3.1-flash-lite"
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    chat_timeout_sec: float = 60.0
    chat_temperature: float = 0.2
    chat_max_output_tokens: int = 1024
    # 0 = tắt phần "suy nghĩ" của model. Đo trên khóa của khách: bật thì 3,9 giây, tắt còn 2,6 giây, và phần
    # suy nghĩ ăn vào hạn mức token đầu ra nên câu trả lời hay bị cắt giữa chừng.
    chat_thinking_budget: int = 0
    # Thử lại khi nhà cung cấp trả 429 (quá số request mỗi phút) hoặc 503 (quá tải). Đo 2026-09-20: khóa của
    # khách đang ở GÓI MIỄN PHÍ, chỉ 5 request mỗi phút với gemini-3.6-flash; gemini-3.1-flash-lite cao hơn
    # (24 request liên tiếp vẫn không bị chặn).
    chat_retries: int = 1
    chat_retry_delay_sec: float = 2.0
    chat_max_chars: int = 1000  # độ dài tối đa một câu hỏi
    chat_history_turns: int = 8  # số lượt gần nhất đưa lại cho model
    # Lượt hỏi dùng thử: 10 lượt cho CẢ ĐỜI tài khoản (Free và Pay-per-song dùng chung), không cấp lại. Chỉ đếm câu hỏi
    # từ `chat_trial_since` (ngày áp dụng gói mới) để tài khoản cũ cũng bắt đầu từ 0. Khách chưa đăng nhập không hỏi được.
    chat_trial_quota: int = 10
    chat_trial_since: datetime = datetime(2026, 11, 19)

    # Email nhắc luyện tập cho người đang có Premium (quyền lợi Premium trong file khách gửi 2026-11-19).
    practice_reminder_enabled: bool = True
    practice_reminder_idle_days: float = 3  # bỏ tập bao nhiêu ngày thì nhắc
    practice_reminder_repeat_days: float = 7  # vẫn chưa tập lại thì bao lâu sau mới nhắc tiếp
    practice_reminder_interval_sec: float = 3600  # chu kỳ quét

    @property
    def sqlite_path(self) -> Path:
        return self.data_dir / "pianoai.sqlite3"

    @property
    def files_dir(self) -> Path:
        return self.data_dir / "files"

    @property
    def work_dir(self) -> Path:
        return self.data_dir / "work"

    @property
    def cache_dir(self) -> Path:
        """Bản sao tạm của file trên S3 khi cần đường dẫn local (ffprobe, kaggle CLI)."""
        return self.data_dir / "cache"

    @property
    def resolved_database_url(self) -> str:
        return self.database_url or f"sqlite:///{self.sqlite_path.as_posix()}"

    @property
    def kaggle_enabled(self) -> bool:
        return bool(self.kaggle_username and self.kaggle_kernel_slug and self.kaggle_code_dataset)

    @property
    def payos_enabled(self) -> bool:
        return bool(self.payos_client_id and self.payos_api_key and self.payos_checksum_key)

    @property
    def email_enabled(self) -> bool:
        return bool(self.brevo_api_key and self.brevo_sender_email)

    @property
    def chat_enabled(self) -> bool:
        return bool(self.gemini_api_key)

    @property
    def admin_account_pairs(self) -> list[tuple[str, str]]:
        """Tách "email:mat-khau" ở dấu hai chấm đầu tiên; bỏ qua phần tử không đúng dạng."""
        out: list[tuple[str, str]] = []
        for item in self.admin_accounts:
            email, sep, password = item.partition(":")
            if sep and email.strip() and password:
                out.append((email.strip().lower(), password))
        return out


@lru_cache
def get_settings() -> Settings:
    return Settings()

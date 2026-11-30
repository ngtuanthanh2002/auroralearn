"""Nội dung các loại thư. Mỗi hàm trả về một EmailMessage đã có đủ bản HTML và bản chữ thường.

Quy ước trình bày của dự án: không emoji, không em dash. Màu lấy từ logo khách: navy #0e186f,
mint #17e0bc. HTML viết theo kiểu thư điện tử cũ (bảng, style nội tuyến) vì phần lớn ứng dụng đọc
thư bỏ qua CSS ngoài.
"""

from __future__ import annotations

import html
from datetime import datetime
from typing import Optional

from app.services.email import EmailMessage

BRAND = "#0e186f"
MINT = "#17e0bc"
INK = "#111634"
INK_MUTED = "#5b6480"
LINE = "#dde2ee"
PAPER = "#f7f8fb"

PRODUCT = "Aurora"


def _esc(text: str) -> str:
    """Nội dung do người dùng nhập (tên bài, ghi chú) phải escape trước khi đưa vào HTML."""
    return html.escape(text or "", quote=True)


def _money(amount: int) -> str:
    return f"{amount:,}".replace(",", ".") + " đ"


def _date(dt: Optional[datetime]) -> str:
    return dt.strftime("%d/%m/%Y") if dt else "-"


def _datetime(dt: Optional[datetime]) -> str:
    return dt.strftime("%H:%M ngày %d/%m/%Y") if dt else "-"


def _layout(title: str, lines: list[str], button: Optional[tuple[str, str]] = None, foot: str = "") -> str:
    """`lines` là các đoạn văn (HTML đã an toàn, giá trị người dùng nhập đã qua `_esc`), `button` là (nhãn, đường dẫn).

    `title`, nhãn nút và đường dẫn là chữ thường: escape tại đây (tiêu đề có thể chứa tên lớp, tên trường do người dùng đặt).
    """
    title = _esc(title)
    body = "".join(
        f'<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:{INK}">{line}</p>' for line in lines
    )
    btn = ""
    if button is not None:
        label, href = _esc(button[0]), _esc(button[1])
        btn = (
            f'<p style="margin:26px 0 8px"><a href="{href}" '
            f'style="display:inline-block;background:{BRAND};color:#ffffff;text-decoration:none;'
            f'padding:13px 26px;border-radius:12px;font-weight:700;font-size:15px">{label}</a></p>'
            f'<p style="margin:0 0 4px;font-size:12px;color:{INK_MUTED}">'
            f'Nút không bấm được thì mở liên kết này:</p>'
            f'<p style="margin:0;font-size:12px;word-break:break-all"><a href="{href}" '
            f'style="color:{BRAND}">{href}</a></p>'
        )
    footer = (
        f'<p style="margin:0;font-size:12px;line-height:1.6;color:{INK_MUTED}">{foot}</p>' if foot else ""
    )
    return f"""<!doctype html>
<html lang="vi"><body style="margin:0;padding:24px 12px;background:{PAPER};
font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto">
<tr><td style="padding:0 0 18px">
  <span style="font-size:20px;font-weight:800;letter-spacing:.14em;color:{BRAND}">AURORA</span>
  <span style="display:inline-block;width:34px;height:4px;background:{MINT};border-radius:2px;
  margin-left:10px;vertical-align:middle"></span>
</td></tr>
<tr><td style="background:#ffffff;border:1px solid {LINE};border-radius:16px;padding:28px 26px">
  <h1 style="margin:0 0 16px;font-size:20px;line-height:1.35;color:{INK}">{title}</h1>
  {body}{btn}
</td></tr>
<tr><td style="padding:16px 4px 0">{footer}</td></tr>
</table></body></html>"""


def _text(title: str, lines: list[str], url: str = "", foot: str = "") -> str:
    parts = [title, ""] + lines
    if url:
        parts += ["", url]
    if foot:
        parts += ["", foot]
    return "\n".join(parts)


SAFETY_FOOT = (
    f"Thư tự động từ {PRODUCT}. Nếu bạn không thực hiện yêu cầu này, bỏ qua thư là xong, "
    "tài khoản của bạn không bị ảnh hưởng."
)


def verify_email(to_email: str, url: str, hours: int) -> EmailMessage:
    title = f"Xác minh email cho tài khoản {PRODUCT}"
    lines = [
        "Cảm ơn bạn đã tạo tài khoản. Bấm nút bên dưới để xác minh địa chỉ email này.",
        f"Liên kết có hạn {hours} giờ.",
        "Xác minh email giúp bạn lấy lại mật khẩu khi quên, và nhận thông báo khi giáo viên giao bài.",
    ]
    return EmailMessage(
        to_email=to_email,
        subject=f"Xác minh email {PRODUCT}",
        html=_layout(title, lines, ("Xác minh email", url), SAFETY_FOOT),
        text=_text(title, lines, url, SAFETY_FOOT),
        tags=["verify"],
    )


def password_reset(to_email: str, url: str, minutes: int) -> EmailMessage:
    title = "Đặt lại mật khẩu"
    lines = [
        f"Có yêu cầu đặt lại mật khẩu cho tài khoản <strong>{_esc(to_email)}</strong>.",
        f"Bấm nút bên dưới để đặt mật khẩu mới. Liên kết có hạn {minutes} phút và chỉ dùng được một lần.",
        "Sau khi đổi mật khẩu, mọi thiết bị đang đăng nhập sẽ bị đăng xuất.",
    ]
    return EmailMessage(
        to_email=to_email,
        subject=f"Đặt lại mật khẩu {PRODUCT}",
        html=_layout(title, lines, ("Đặt mật khẩu mới", url), SAFETY_FOOT),
        text=_text(title, [html.unescape(l.replace("<strong>", "").replace("</strong>", "")) for l in lines], url, SAFETY_FOOT),
        tags=["reset"],
    )


def payment_receipt(
    to_email: str, plan_name: str, amount: int, order_code: int, expires_at: Optional[datetime], url: str
) -> EmailMessage:
    title = "Đã nhận thanh toán"
    lines = [
        f"Gói <strong>{_esc(plan_name)}</strong> của bạn đã được kích hoạt.",
        f"Số tiền: <strong>{_money(amount)}</strong>. Mã đơn: {order_code}.",
        f"Gói có hiệu lực tới hết ngày {_date(expires_at)}.",
        "Hệ thống không tự động trừ tiền khi hết hạn. Mua gia hạn Premium trước ngày hết hạn thì kỳ mới bắt đầu "
        "khi kỳ cũ kết thúc, bạn không mất ngày nào; lượt chưa dùng của mỗi kỳ hết hạn cùng kỳ đó.",
    ]
    plain = [
        f"Gói {plan_name} của bạn đã được kích hoạt.",
        f"Số tiền: {_money(amount)}. Mã đơn: {order_code}.",
        f"Gói có hiệu lực tới hết ngày {_date(expires_at)}.",
        "Hệ thống không tự động trừ tiền khi hết hạn.",
    ]
    foot = f"Giữ thư này làm biên nhận. Thư tự động từ {PRODUCT}."
    return EmailMessage(
        to_email=to_email,
        subject=f"Biên nhận thanh toán {PRODUCT} - đơn {order_code}",
        html=_layout(title, lines, ("Xem thư viện bài", url), foot),
        text=_text(title, plain, url, foot),
        tags=["payment"],
    )


def practice_reminder(to_email: str, idle_days: int, url: str, settings_url: str) -> EmailMessage:
    """Nhắc luyện tập (quyền lợi Premium, khách 2026-11-19)."""
    title = "Hôm nay mình luyện đàn nhé"
    lines = [
        f"Đã {idle_days} ngày bạn chưa luyện tập trên {PRODUCT}.",
        "Chỉ cần 10 phút: mở lại bài đang học, chọn một đoạn ngắn và chơi chậm ở 70% tốc độ.",
        f'Không muốn nhận thư nhắc nữa? Tắt ở <a href="{_esc(settings_url)}">trang Tiến độ</a>.',
    ]
    plain = [
        f"Đã {idle_days} ngày bạn chưa luyện tập trên {PRODUCT}.",
        "Chỉ cần 10 phút: mở lại bài đang học, chọn một đoạn ngắn và chơi chậm ở 70% tốc độ.",
        f"Tắt thư nhắc ở trang Tiến độ: {settings_url}",
    ]
    foot = f"Thư tự động từ {PRODUCT}, gửi cho tài khoản Premium đang bật nhắc luyện tập."
    return EmailMessage(
        to_email=to_email,
        subject=f"{PRODUCT}: đã {idle_days} ngày bạn chưa luyện đàn",
        html=_layout(title, lines, ("Luyện tập ngay", url), foot),
        text=_text(title, plain, url, foot),
        tags=["practice-reminder"],
    )


def assignment_new(
    to_email: str,
    class_name: str,
    assignment_title: str,
    song_title: str,
    due_at: Optional[datetime],
    url: str,
) -> EmailMessage:
    title = f"Bài mới trong lớp {class_name}"
    han = f"Hạn nộp: {_datetime(due_at)}." if due_at else "Bài này không đặt hạn nộp."
    lines = [
        f"Giáo viên vừa giao bài <strong>{_esc(assignment_title)}</strong>.",
        f"Bài luyện: {_esc(song_title)}. {han}",
        "Bạn chỉ cần vào luyện, hệ thống tự ghi nhận kết quả, không phải bấm nộp bài.",
    ]
    plain = [
        f"Giáo viên vừa giao bài {assignment_title}.",
        f"Bài luyện: {song_title}. {han}",
        "Bạn chỉ cần vào luyện, hệ thống tự ghi nhận kết quả, không phải bấm nộp bài.",
    ]
    foot = f"Thư tự động từ {PRODUCT}."
    return EmailMessage(
        to_email=to_email,
        subject=f"[{class_name}] Bài mới: {assignment_title}",
        html=_layout(title, lines, ("Vào luyện bài", url), foot),
        text=_text(title, plain, url, foot),
        tags=["assignment"],
    )


def org_invite(to_email: str, org_name: str, role_label: str, url: str) -> EmailMessage:
    title = f"Bạn đã được thêm vào {org_name}"
    lines = [
        f"Tài khoản <strong>{_esc(to_email)}</strong> vừa được thêm vào {_esc(org_name)} với vai trò "
        f"<strong>{_esc(role_label)}</strong>.",
        "Trong thời hạn gói Education của trung tâm, bạn luyện các bài giáo viên giao mà không phải mua gói riêng.",
    ]
    plain = [
        f"Tài khoản {to_email} vừa được thêm vào {org_name} với vai trò {role_label}.",
        "Trong thời hạn gói Education của trung tâm, bạn luyện các bài giáo viên giao mà không phải mua gói riêng.",
    ]
    foot = f"Thư tự động từ {PRODUCT}."
    return EmailMessage(
        to_email=to_email,
        subject=f"{PRODUCT}: bạn đã được thêm vào {org_name}",
        html=_layout(title, lines, ("Mở trang lớp học", url), foot),
        text=_text(title, plain, url, foot),
        tags=["org-invite"],
    )


def publish_decision(to_email: str, song_title: str, approved: bool, note: Optional[str], url: str) -> EmailMessage:
    if approved:
        title = "Bài của bạn đã được đưa vào thư viện chung"
        lines = [f"Bài <strong>{_esc(song_title)}</strong> đã được quản trị viên duyệt và hiện trong thư viện chung."]
        plain = [f"Bài {song_title} đã được quản trị viên duyệt và hiện trong thư viện chung."]
    else:
        title = "Bài của bạn chưa được đưa vào thư viện chung"
        lines = [f"Quản trị viên chưa duyệt công khai bài <strong>{_esc(song_title)}</strong>. Bài vẫn nằm trong thư viện riêng của bạn."]
        plain = [f"Quản trị viên chưa duyệt công khai bài {song_title}. Bài vẫn nằm trong thư viện riêng của bạn."]
    if note:
        lines.append(f"Ghi chú: {_esc(note)}")
        plain.append(f"Ghi chú: {note}")
    foot = f"Thư tự động từ {PRODUCT}."
    return EmailMessage(
        to_email=to_email,
        subject=f"{PRODUCT}: {title.lower()}",
        html=_layout(title, lines, ("Mở bài", url), foot),
        text=_text(title, plain, url, foot),
        tags=["publish-decision"],
    )


def copyright_takedown(to_email: str, song_title: str, deleted: bool, note: Optional[str]) -> EmailMessage:
    title = "Bài của bạn đã bị gỡ do báo cáo vi phạm bản quyền"
    what = "đã bị xóa" if deleted else "đã được gỡ khỏi thư viện chung (bạn vẫn xem được trong thư viện riêng)"
    lines = [f"Bài <strong>{_esc(song_title)}</strong> {what} sau khi quản trị viên xem xét báo cáo vi phạm bản quyền."]
    plain = [f"Bài {song_title} {what} sau khi quản trị viên xem xét báo cáo vi phạm bản quyền."]
    if note:
        lines.append(f"Ghi chú: {_esc(note)}")
        plain.append(f"Ghi chú: {note}")
    lines.append("Nếu bạn cho rằng đây là nhầm lẫn, hãy trả lời thư này kèm bằng chứng quyền sử dụng.")
    plain.append("Nếu bạn cho rằng đây là nhầm lẫn, hãy trả lời thư này kèm bằng chứng quyền sử dụng.")
    foot = f"Thư tự động từ {PRODUCT}."
    return EmailMessage(
        to_email=to_email,
        subject=f"{PRODUCT}: bài {song_title} đã bị gỡ",
        html=_layout(title, lines, None, foot),
        text=_text(title, plain, "", foot),
        tags=["copyright-takedown"],
    )


def copyright_report_result(to_email: str, song_title: str, outcome: str) -> EmailMessage:
    """outcome: removed | deleted | rejected."""
    title = "Kết quả xử lý báo cáo vi phạm bản quyền"
    text_outcome = {
        "removed": "đã được gỡ khỏi thư viện chung",
        "deleted": "đã bị xóa khỏi hệ thống",
        "rejected": "được giữ lại sau khi xem xét (chưa đủ căn cứ để gỡ)",
    }[outcome]
    lines = [f"Cảm ơn bạn đã báo cáo. Bài <strong>{_esc(song_title)}</strong> {text_outcome}."]
    plain = [f"Cảm ơn bạn đã báo cáo. Bài {song_title} {text_outcome}."]
    foot = f"Thư tự động từ {PRODUCT}."
    return EmailMessage(
        to_email=to_email,
        subject=f"{PRODUCT}: kết quả báo cáo bản quyền",
        html=_layout(title, lines, None, foot),
        text=_text(title, plain, "", foot),
        tags=["copyright-report"],
    )

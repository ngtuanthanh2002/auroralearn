"""Đo độ chính xác của trợ lý: hỏi Gemini THẬT bằng đúng lời nhắc mà sản phẩm dùng, rồi chấm từng câu.

Cách chấm: mỗi câu hỏi có danh sách `must` (mỗi mục là một biểu thức chính quy, câu trả lời phải khớp ÍT NHẤT
một trong các nhánh `a|b`) và `must_not` (không được khớp mục nào). Đây là cách chấm máy móc, không cần người
đọc, nên chạy lại được sau mỗi lần sửa sổ tay.

Dùng:
    cd server
    .venv/Scripts/python.exe ../tools/chat-eval/run_eval.py            # chạy toàn bộ
    .venv/Scripts/python.exe ../tools/chat-eval/run_eval.py --lan 3    # chạy 3 lần để xem dao động

Khóa API đọc từ `.secrets/gemini.env` ở gốc repo (thư mục này đã gitignore).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "server"))

from app.config import Settings  # noqa: E402
from app.services import chat  # noqa: E402


def load_key() -> str:
    env = (REPO / ".secrets" / "gemini.env").read_text(encoding="utf-8")
    for line in env.splitlines():
        if line.startswith("GEMINI_API_KEY="):
            return line.split("=", 1)[1].strip()
    raise SystemExit("Không thấy GEMINI_API_KEY trong .secrets/gemini.env")


def ask(settings: Settings, question: str, khong_so_tay: bool = False) -> str:
    bot = chat.make_chat(settings)
    if khong_so_tay:
        # Mốc so sánh: vẫn là trợ lý của Aurora nhưng KHÔNG được nạp sổ tay sản phẩm.
        prompt = chat.RULES
    else:
        prompt = chat.build_system_prompt(settings, "free", "/learn/abc")
    return "".join(bot.stream(prompt, [chat.ChatTurn(role="user", content=question)]))


def score(answer: str, case: dict) -> tuple[bool, list[str]]:
    loi = []
    for pattern in case.get("must", []):
        if not re.search(pattern, answer, re.IGNORECASE):
            loi.append(f"thiếu: {pattern}")
    for pattern in case.get("must_not", []):
        if re.search(pattern, answer, re.IGNORECASE):
            loi.append(f"nói điều không được nói: {pattern}")
    return (not loi), loi


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lan", type=int, default=1, help="số lần chạy mỗi câu (đo dao động)")
    ap.add_argument("--chi", default=None, help="chỉ chạy câu có id này")
    ap.add_argument("--ra", default=None, help="ghi toàn bộ câu trả lời ra file JSON")
    ap.add_argument("--model", default=None, help="đổi model, ví dụ gemini-3.1-flash-lite")
    ap.add_argument(
        "--khong-so-tay",
        action="store_true",
        help="mốc so sánh: bỏ sổ tay sản phẩm khỏi lời nhắc, để thấy sổ tay giúp được bao nhiêu",
    )
    ap.add_argument(
        "--nghi",
        type=float,
        default=0.0,
        help="giây nghỉ giữa hai câu. Gói miễn phí của gemini-3.6-flash chỉ cho 5 request mỗi phút (đo 2026-09-20)",
    )
    args = ap.parse_args()

    cases = json.loads((Path(__file__).parent / "questions.json").read_text(encoding="utf-8"))
    if args.chi:
        cases = [c for c in cases if c["id"] == args.chi]

    # Cấu hình giống production: chưa bật thanh toán, đã bật email.
    settings = Settings(
        _env_file=None,
        gemini_api_key=load_key(),
        brevo_api_key="co-that",
        brevo_sender_email="no-reply@aurora.test",
        **({"gemini_model": args.model} if args.model else {}),
    )
    print(f"Model: {settings.gemini_model} | {len(cases)} câu | {args.lan} lần\n")

    ghi = []
    dat_tong = 0
    tong = 0
    t0 = time.time()
    for case in cases:
        ket_qua = []
        for _ in range(args.lan):
            try:
                answer = ask(settings, case["q"], args.khong_so_tay)
            except Exception as e:  # noqa: BLE001 - ghi lại rồi chạy tiếp
                answer = f"[LỖI GỌI API] {e}"
            ok, loi = score(answer, case)
            ket_qua.append((ok, loi, answer))
            ghi.append({"id": case["id"], "q": case["q"], "answer": answer, "ok": ok, "loi": loi})
            tong += 1
            dat_tong += int(ok)
        if args.nghi:
            time.sleep(args.nghi)
        dat = sum(1 for ok, _, _ in ket_qua if ok)
        dau = "OK  " if dat == args.lan else ("MOT PHAN" if dat else "SAI ")
        print(f"{dau} [{case['id']}] {dat}/{args.lan}  {case['q']}")
        for ok, loi, answer in ket_qua:
            if not ok:
                print(f"       {', '.join(loi)}")
                print(f"       trả lời: {answer[:260].replace(chr(10), ' ')}")

    print(f"\nĐẠT {dat_tong}/{tong} ({dat_tong / max(1, tong):.0%}) trong {time.time() - t0:.0f} giây")
    if args.ra:
        Path(args.ra).write_text(json.dumps(ghi, ensure_ascii=False, indent=2), encoding="utf-8")
        print("Đã ghi câu trả lời vào", args.ra)


if __name__ == "__main__":
    main()

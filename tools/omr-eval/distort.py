"""Tạo bản "ảnh chụp bằng điện thoại" từ trang sheet sạch để đo OMR trong điều kiện gần thật.

Biến đổi (cố định theo seed để đo lại được):
  - phối cảnh: dịch 4 góc ngẫu nhiên tới 4% cạnh (chụp nghiêng), xoay tới 2 độ;
  - nền giấy ngà, ánh sáng không đều (độ sáng giảm tới 25% về một góc);
  - làm mờ Gauss (sigma 1.0-1.6), nhiễu Gauss (độ lệch 6), nén JPEG chất lượng 60.
Đây là GIẢ LẬP, không thay được ảnh chụp thật; số đo trên bộ này ghi rõ là giả lập.

  python tools/omr-eval/distort.py --dir D:/tmp/omr-eval
"""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2
import numpy as np


def photo(img: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    h, w = img.shape[:2]
    pad = int(0.06 * max(h, w))
    paper = np.full((h + 2 * pad, w + 2 * pad, 3), (232, 238, 243), np.uint8)  # BGR: giấy hơi ngà
    paper[pad : pad + h, pad : pad + w] = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR) if img.ndim == 2 else img[:, :, :3]
    H, W = paper.shape[:2]
    src = np.float32([[0, 0], [W, 0], [W, H], [0, H]])
    jitter = rng.uniform(-0.04, 0.04, size=(4, 2)) * [W, H]
    dst = np.float32(src + jitter)
    M = cv2.getPerspectiveTransform(src, dst)
    out = cv2.warpPerspective(paper, M, (W, H), borderMode=cv2.BORDER_CONSTANT, borderValue=(90, 90, 95))
    R = cv2.getRotationMatrix2D((W / 2, H / 2), float(rng.uniform(-2, 2)), 1.0)
    out = cv2.warpAffine(out, R, (W, H), borderMode=cv2.BORDER_CONSTANT, borderValue=(90, 90, 95))
    # Ánh sáng không đều
    gx, gy = np.meshgrid(np.linspace(0, 1, W), np.linspace(0, 1, H))
    ang = rng.uniform(0, 2 * np.pi)
    grad = 1.0 - 0.25 * ((np.cos(ang) * gx + np.sin(ang) * gy) - min(0, np.cos(ang)) - min(0, np.sin(ang))) / 1.5
    out = np.clip(out.astype(np.float32) * grad[..., None], 0, 255)
    out = cv2.GaussianBlur(out, (0, 0), float(rng.uniform(1.0, 1.6)))
    out = np.clip(out + rng.normal(0, 6, out.shape), 0, 255).astype(np.uint8)
    ok, enc = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 60])
    return cv2.imdecode(enc, cv2.IMREAD_COLOR)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()
    d = Path(args.dir)
    (d / "photo").mkdir(exist_ok=True)
    rng = np.random.default_rng(args.seed)
    for f in sorted((d / "clean").glob("*.png")):
        img = cv2.imread(str(f), cv2.IMREAD_COLOR)
        cv2.imwrite(str(d / "photo" / (f.stem + ".jpg")), photo(img, rng), [cv2.IMWRITE_JPEG_QUALITY, 92])
    print("xong", len(list((d / "photo").glob("*.jpg"))))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

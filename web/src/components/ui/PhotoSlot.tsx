"use client";

import Image from "next/image";
import { useState } from "react";

interface PhotoSlotProps {
  /** Đường dẫn trong web/public, ví dụ "/images/hero-hands-piano.jpg" (danh sách: docs/03-prompt-anh-web.md). */
  src: string;
  alt: string;
  /** Kích thước hiển thị theo breakpoint cho next/image (bắt buộc khi dùng fill). */
  sizes: string;
  /** Lớp của khung ngoài: nên có tỉ lệ khung (aspect-*) và bo góc. */
  className?: string;
  /** Ảnh đầu trang: tải sớm. */
  preload?: boolean;
}

/**
 * Khung ảnh chụp. Khi file ảnh chưa có (chưa tạo ảnh), hiện nền trung tính thay vì biểu tượng ảnh vỡ;
 * ở môi trường dev hiện thêm tên file cần bổ sung.
 */
export function PhotoSlot({ src, alt, sizes, className = "", preload = false }: PhotoSlotProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div className={`relative overflow-hidden bg-surface-2 ${className}`}>
      {failed ? (
        <div className="photo-fallback absolute inset-0 flex items-end p-4" role="img" aria-label={alt}>
          {process.env.NODE_ENV === "development" && (
            <span className="rounded bg-black/60 px-2 py-1 font-mono text-[11px] text-ink">Thiếu ảnh: {src}</span>
          )}
        </div>
      ) : (
        <Image src={src} alt={alt} fill sizes={sizes} preload={preload} className="object-cover" onError={() => setFailed(true)} />
      )}
    </div>
  );
}

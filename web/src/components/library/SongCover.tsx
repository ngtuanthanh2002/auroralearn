"use client";

import { ImageOff, ImagePlus, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { API_BASE_URL, apiFetch, fetchImageUrl } from "@/lib/api/client";
import { errorMessage, toast } from "@/lib/state/toastStore";
import { SongThumb, type SongPreview } from "./SongThumb";

/**
 * Hình của bài trong thư viện: ảnh bìa người dùng tải lên nếu có, không thì hình nốt nhạc thật của bài (SongThumb).
 * Chủ bài và admin đổi / bỏ được ảnh ngay trên thẻ (user 2026-10-25: "cho thêm phần sửa hình ảnh bài").
 *
 * - Ảnh được cắt giữa về tỉ lệ 16:10 (đúng khung thư viện) và thu nhỏ về 640 px ngay trong trình duyệt trước khi gửi:
 *   ảnh điện thoại vài MB còn vài chục KB, và bỏ luôn dữ liệu EXIF (vị trí chụp) vì vẽ lại qua canvas.
 * - Bài riêng tư: thẻ <img> không gửi được token nên tải ảnh bằng fetch kèm token rồi hiện qua object URL.
 */
const COVER_W = 640;
const COVER_H = 400;
const ACCEPT = "image/png,image/jpeg,image/webp";

export interface CoverSong {
  id: string;
  title: string;
  isPublic?: boolean;
  coverUrl?: string | null;
  preview?: SongPreview | null;
}

export function SongCover({
  song,
  editable,
  href,
  onChanged,
}: {
  song: CoverSong;
  editable: boolean;
  /** Bấm vào ảnh thì mở trang này (học bài). Nút sửa ảnh nằm NGOÀI liên kết (HTML không cho lồng nút trong <a>). */
  href: string;
  /** Báo cho danh sách URL ảnh mới (null = đã bỏ ảnh) và trạng thái công khai mới nếu máy chủ đổi. */
  onChanged: (coverUrl: string | null, publishState?: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setBusy(true);
    try {
      const blob = await toCoverBlob(file);
      const form = new FormData();
      form.append("file", blob, blob.type === "image/webp" ? "cover.webp" : "cover.jpg");
      const res = await apiFetch<{ coverUrl: string; publishState: string }>(`/songs/${encodeURIComponent(song.id)}/cover`, {
        method: "PUT",
        body: form,
      });
      onChanged(res.coverUrl, res.publishState);
      toast.success(
        res.publishState === "pending" && song.isPublic
          ? `Đã đổi ảnh bài "${song.title}". Bài đang công khai nên chờ quản trị viên duyệt lại.`
          : `Đã đổi ảnh bài "${song.title}".`,
      );
    } catch (e: unknown) {
      toast.error(`Không đổi được ảnh: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function removeCover() {
    if (!window.confirm(`Bỏ ảnh của bài "${song.title}" và dùng lại hình nốt nhạc?`)) return;
    setBusy(true);
    try {
      await apiFetch<void>(`/songs/${encodeURIComponent(song.id)}/cover`, { method: "DELETE" });
      onChanged(null);
      toast.success(`Đã bỏ ảnh bài "${song.title}".`);
    } catch (e: unknown) {
      toast.error(`Không bỏ được ảnh: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="group/cover relative">
      <Link href={href} className="block" aria-label={`Học bài ${song.title}`}>
        {song.coverUrl ? (
          // key: đổi ảnh thì dựng lại phần tử, không phải tự xóa state trong effect
          <CoverImage key={song.coverUrl} url={song.coverUrl} isPublic={song.isPublic === true} title={song.title} preview={song.preview} />
        ) : (
          <SongThumb preview={song.preview} className="aspect-[16/10] h-auto w-full rounded-2xl" />
        )}
      </Link>
      {editable && (
        <div className="absolute inset-x-1.5 bottom-1.5 flex justify-end gap-1 opacity-100 transition sm:opacity-0 sm:group-hover/cover:opacity-100 sm:group-focus-within/cover:opacity-100">
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={(e) => {
              e.preventDefault();
              input.current?.click();
            }}
            className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-brand shadow hover:bg-white disabled:opacity-70"
          >
            {busy ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <ImagePlus className="size-3.5" aria-hidden />}
            {song.coverUrl ? "Đổi ảnh" : "Thêm ảnh"}
          </button>
          {song.coverUrl && (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                void removeCover();
              }}
              className="inline-flex items-center rounded-full bg-white/95 px-2 py-1 text-brand shadow hover:bg-white disabled:opacity-70"
              title="Bỏ ảnh, dùng hình nốt nhạc"
            >
              <ImageOff className="size-3.5" aria-label={`Bỏ ảnh bài ${song.title}`} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CoverImage({ url, isPublic, title, preview }: { url: string; isPublic: boolean; title: string; preview?: SongPreview | null }) {
  // Bài công khai: tải thẳng (trình duyệt tự cache). Bài riêng tư: tải kèm token -> object URL.
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (isPublic) return;
    let made: string | null = null;
    let alive = true;
    fetchImageUrl(url)
      .then((u) => {
        made = u;
        if (alive) setBlobUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [url, isPublic]);

  const src = isPublic ? `${API_BASE_URL}${url}` : blobUrl;
  if (failed) return <SongThumb preview={preview} className="aspect-[16/10] h-auto w-full rounded-2xl" />;
  if (!src) return <div className="aspect-[16/10] w-full animate-pulse rounded-2xl bg-surface-2" aria-hidden />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh từ API (có thể là object URL), không qua tối ưu ảnh của Next
    <img
      src={src}
      alt={`Ảnh bìa bài ${title}`}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="aspect-[16/10] h-auto w-full rounded-2xl object-cover"
    />
  );
}

/** Cắt giữa về 16:10, thu nhỏ về tối đa 640x400, xuất WebP (trình duyệt không hỗ trợ thì JPEG). */
async function toCoverBlob(file: File): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error("Chỉ nhận ảnh PNG, JPEG hoặc WebP (ảnh HEIC của iPhone hãy chụp màn hình hoặc đổi sang JPEG).");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Không đọc được ảnh này.");
  }
  const ratio = COVER_W / COVER_H;
  let sw = bitmap.width;
  let sh = bitmap.height;
  if (sw / sh > ratio) sw = Math.round(sh * ratio);
  else sh = Math.round(sw / ratio);
  const sx = Math.round((bitmap.width - sw) / 2);
  const sy = Math.round((bitmap.height - sh) / 2);
  const scale = Math.min(1, COVER_W / sw);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không xử lý được ảnh.");
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const toBlob = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
  // Safari cũ không xuất được WebP: toBlob trả PNG hoặc null -> dùng JPEG.
  const webp = await toBlob("image/webp");
  if (webp && webp.type === "image/webp") return webp;
  const jpeg = await toBlob("image/jpeg");
  if (!jpeg) throw new Error("Không nén được ảnh.");
  return jpeg;
}

"use client";

import type { CursorType, OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { useEffect, useRef, useState } from "react";
import { fetchText } from "@/lib/api/client";
import { secondsToQuarters } from "@/lib/sheet/sheetTime";
import type { Difficulty, Song } from "@/lib/song/types";

/**
 * Bản nhạc (sheet) của bài, dựng bằng OpenSheetMusicDisplay từ MusicXML máy chủ tạo theo bản phối đang tập
 * (`GET /songs/{id}/export.musicxml?difficulty=`, hai khuông: khóa Sol tay phải, khóa Fa tay trái).
 * Con trỏ trên sheet chạy theo thời gian bài (cùng cách quy đổi giây -> nốt đen với máy chủ, xem lib/sheet/sheetTime.ts).
 * Khách 19.09.26: "bài không có sheet thì app tạo sheet nhạc và hướng dẫn".
 */
/**
 * OSMD đặt kích thước con trỏ bằng THUỘC TÍNH height/width của ảnh, còn CSS nền của Tailwind (`img { height: auto;
 * max-width: 100% }`) ghi đè thành cao 1px (đo 19.09.26: thuộc tính 120, thực tế 1px) nên con trỏ gần như vô hình.
 * Chép sang style inline (thắng CSS nền) sau mỗi lần OSMD cập nhật con trỏ.
 */
function fixCursorSize(osmd: OpenSheetMusicDisplay) {
  const img = osmd.cursor.cursorElement;
  if (!img) return;
  const h = img.getAttribute("height");
  const w = img.getAttribute("width");
  if (h) img.style.height = `${h}px`;
  if (w) img.style.width = `${w}px`;
  img.style.maxWidth = "none";
}

export function SheetView({ song, difficulty, getSongTime }: { song: Song; difficulty: Difficulty; getSongTime: () => number }) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let cancelled = false;
    let raf = 0;
    let osmd: OpenSheetMusicDisplay | null = null;
    const toQ = secondsToQuarters(song);

    (async () => {
      setStatus("loading");
      try {
        const [{ OpenSheetMusicDisplay }, xml] = await Promise.all([
          import("opensheetmusicdisplay"),
          fetchText(`/songs/${encodeURIComponent(song.id)}/export.musicxml?difficulty=${difficulty}`),
        ]);
        if (cancelled) return;
        box.innerHTML = "";
        osmd = new OpenSheetMusicDisplay(box, {
          autoResize: true,
          drawTitle: false,
          followCursor: true,
          drawPartNames: true,
          // Kiểu 0 = tô sáng cả cột nốt hiện tại (OSMDOptions.d.ts CursorType.Standard), màu mint của logo cho dễ thấy.
          cursorsOptions: [{ type: 0 as CursorType, color: "#17e0bc", alpha: 0.45, follow: true }],
        });
        await osmd.load(xml);
        if (cancelled) return;
        osmd.render();
        osmd.cursor.show();
        fixCursorSize(osmd);
        setStatus("ready");

        // Đưa con trỏ tới nốt đang phát: tiến tới khi nốt KẾ TIẾP đã tới giờ; tua lùi (lặp, chơi lại) thì về đầu rồi tiến.
        let lastQ = -Infinity;
        const tick = () => {
          raf = requestAnimationFrame(tick);
          const o = osmd;
          if (!o) return;
          const q = toQ(getSongTime()) + 1e-3;
          if (Math.abs(q - lastQ) < 1e-3) return;
          if (q < lastQ - 0.01) o.cursor.reset();
          lastQ = q;
          const it = o.cursor.Iterator;
          let moved = false;
          while (!it.EndReached) {
            const clone = it.clone();
            clone.moveToNext();
            if (clone.EndReached || clone.currentTimeStamp.RealValue * 4 > q) break;
            o.cursor.next();
            moved = true;
          }
          if (moved) {
            o.cursor.update();
            fixCursorSize(o);
          }
        };
        raf = requestAnimationFrame(tick);
      } catch (e) {
        if (cancelled) return;
        setStatus("error");
        setError(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      osmd?.clear();
      box.innerHTML = "";
    };
  }, [song, difficulty, getSongTime]);

  return (
    <div className="card p-4 md:p-5" data-testid="sheet-view">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl text-ink">Bản nhạc</h2>
        <p className="text-xs text-ink-muted">
          Khuông trên: tay phải (khóa Sol). Khuông dưới: tay trái (khóa Fa). Vạch xanh chạy theo nốt đang tới.
        </p>
      </div>
      {status === "loading" && <p className="mt-3 text-sm text-ink-muted">Đang dựng bản nhạc…</p>}
      {status === "error" && (
        <p className="mt-3 text-sm text-rose-700">
          Chưa dựng được bản nhạc ({error}). Bản nhạc do máy chủ tạo từ bài, cần kết nối mạng.
        </p>
      )}
      <div ref={boxRef} className="mt-2 max-h-[420px] overflow-y-auto" />
    </div>
  );
}

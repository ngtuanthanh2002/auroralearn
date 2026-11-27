"use client";

import { motion } from "motion/react";
import { CameraOff, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * Soi tư thế tay bằng webcam (ảnh lật gương). Không ghi hình, không gửi đi đâu:
 * stream chỉ hiển thị trong trình duyệt và tắt ngay khi đóng panel.
 */
export function CameraPanel() {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<"loading" | "live" | "denied" | "unsupported">("loading");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("unsupported");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 960 } }, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => undefined);
        }
        setStatus("live");
      } catch {
        if (!cancelled) setStatus("denied");
      }
    })();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="overflow-hidden"
    >
      <div className="mt-4 grid gap-4 rounded-2xl border border-white/10 bg-white/5 p-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="relative aspect-video overflow-hidden rounded-xl bg-stage-2">
          <video ref={video} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
          {status === "live" && (
            <>
              {/* Khung căn: cổ tay nên nằm ngang vạch này */}
              <div aria-hidden className="pointer-events-none absolute inset-x-6 top-[62%] border-t-2 border-dashed border-mint/70">
                <span className="absolute -top-6 left-0 rounded bg-mint px-1.5 py-0.5 text-[10px] font-bold text-brand">Cổ tay ngang vạch này</span>
              </div>
              <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/50 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                <span className="size-1.5 animate-pulse rounded-full bg-red-400" /> Live · chỉ hiện trên máy bạn
              </span>
            </>
          )}
          {status !== "live" && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/80">
              {status === "loading" ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" aria-hidden /> Đang mở camera…
                </span>
              ) : (
                <span className="flex flex-col items-center gap-2">
                  <CameraOff className="size-6 text-white/60" aria-hidden />
                  {status === "denied"
                    ? "Chưa có quyền dùng camera. Cho phép camera trên thanh địa chỉ rồi bật lại nha."
                    : "Trình duyệt này chưa hỗ trợ camera."}
                </span>
              )}
            </div>
          )}
        </div>
        <ul className="flex flex-col justify-center gap-3 text-sm text-white/85">
          {[
            ["01", "Đặt máy sao cho thấy rõ cả hai bàn tay và mặt phím."],
            ["02", "Cổ tay ngang mặt phím, không gập xuống hay vểnh lên."],
            ["03", "Ngón hơi cong như ôm quả bóng, bấm bằng đầu ngón."],
            ["04", "Vai thả lỏng. Mỏi là nghỉ 30 giây rồi chiến tiếp."],
          ].map(([n, t]) => (
            <li key={n} className="flex gap-3">
              <span className="font-display text-xs font-extrabold text-mint">{n}</span>
              <span>{t}</span>
            </li>
          ))}
        </ul>
      </div>
    </motion.div>
  );
}

"use client";

import { useEffect, useRef } from "react";
import { solfegeName, type KeyboardLayout } from "@/lib/music/notes";
import type { SongNote } from "@/lib/song/types";

export type NoteVisualStatus = "pending" | "hit" | "missed" | "wrong";

export interface FallingNotesProps {
  notes: readonly SongNote[];
  layout: KeyboardLayout;
  /** Trả về thời gian bài hiện tại (giây) - đọc mỗi frame, không gây re-render. */
  getSongTime: () => number;
  /** Trạng thái theo id nốt - Map được cập nhật tại chỗ bởi bộ chấm điểm. */
  statusRef: React.RefObject<Map<string, NoteVisualStatus>>;
  /** Thời điểm các vạch ô nhịp. */
  downbeats?: readonly number[];
  /** Số giây hiển thị phía trên vạch đánh. */
  lookahead?: number;
  height?: number;
  /** Ẩn nốt của một tay (luyện tách tay) - vẫn vẽ mờ. */
  dimHand?: "left" | "right" | null;
  /** Hiện số ngón gợi ý (piano). Đàn tranh / đàn nguyệt: tắt, ngón bấm piano không áp dụng. */
  showFinger?: boolean;
  /** Làn phải NHẤN (đàn dân tộc): nốt vẽ viền nét đứt kèm chữ "nhấn". */
  bendMidis?: ReadonlySet<number>;
}

const COLORS = {
  right: ["#e0a24f", "#a8651a"],
  left: ["#6aa6ec", "#2769c2"],
  none: ["#dcb57a", "#a67a3c"],
  hit: ["#4fbfb1", "#1f7a6f"],
  missed: ["#a59d93", "#6b645c"],
  wrong: ["#e8866a", "#b44a28"],
} as const;

export function FallingNotes({
  notes,
  layout,
  getSongTime,
  statusRef,
  downbeats = [],
  lookahead = 3,
  height = 360,
  dimHand = null,
  showFinger = true,
  bendMidis,
}: FallingNotesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ notes, layout, getSongTime, downbeats, lookahead, dimHand, showFinger, bendMidis });
  useEffect(() => {
    propsRef.current = { notes, layout, getSongTime, downbeats, lookahead, dimHand, showFinger, bendMidis };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const bursts: { x: number; start: number; color: string }[] = [];
    const seenHit = new Set<string>();

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const p = propsRef.current;
      const statuses = statusRef.current;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const now = p.getSongTime();
      const pxPerSec = h / p.lookahead;
      const unit = w / p.layout.whiteKeyCount;
      const keyByMidi = new Map(p.layout.keys.map((k) => [k.midi, k]));

      ctx.clearRect(0, 0, w, h);

      // Bố cục làn đều (đàn tranh / đàn nguyệt, không có phím đen): kẻ ranh giới làn để thấy nốt rơi vào dây nào.
      if (!p.layout.keys.some((k) => k.black)) {
        ctx.fillStyle = "rgba(14,24,111,0.07)";
        for (let i = 1; i < p.layout.whiteKeyCount; i++) ctx.fillRect(Math.round(i * unit), 0, 1, h);
      }

      // Làn phím trắng (nền sọc nhẹ) + vạch Đô
      for (const k of p.layout.keys) {
        if (k.black) continue;
        if (k.midi % 12 === 0) {
          ctx.fillStyle = "rgba(14,24,111,0.14)";  // vạch Đô
          ctx.fillRect(k.x * unit, 0, 1, h);
        }
      }

      // Vạch ô nhịp
      ctx.fillStyle = "rgba(14,24,111,0.10)";  // vạch ô nhịp
      for (const t of p.downbeats) {
        const y = h - (t - now) * pxPerSec;
        if (y < 0 || y > h) continue;
        ctx.fillRect(0, y, w, 1);
      }

      // Nốt
      for (const n of p.notes) {
        const top = n.start + n.duration;
        if (top < now - 0.2 || n.start > now + p.lookahead) continue;
        const key = keyByMidi.get(n.midi);
        if (!key) continue;
        const status = statuses.get(n.id) ?? "pending";
        const x = key.x * unit + 1.5;
        const width = key.width * unit - 3;
        const yBottom = h - (n.start - now) * pxPerSec;
        const yTop = h - (top - now) * pxPerSec;
        const rh = Math.max(6, yBottom - yTop);
        const palette =
          status === "hit" ? COLORS.hit : status === "missed" ? COLORS.missed : status === "wrong" ? COLORS.wrong : COLORS[n.hand ?? "none"];
        const dim = p.dimHand && n.hand === p.dimHand;

        ctx.globalAlpha = dim ? 0.18 : status === "missed" ? 0.55 : 1;
        const grad = ctx.createLinearGradient(0, yTop, 0, yTop + rh);
        grad.addColorStop(0, palette[0]);
        grad.addColorStop(1, palette[1]);
        ctx.fillStyle = grad;
        roundRect(ctx, x, yTop, width, rh, Math.min(8, width / 2));
        ctx.fill();
        const bend = p.bendMidis?.has(n.midi) ?? false;
        if (key.black || bend) {
          ctx.strokeStyle = bend ? "rgba(16,14,12,0.85)" : "rgba(0,0,0,0.35)";
          ctx.lineWidth = bend ? 2 : 1;
          if (bend) ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Nhãn: tên nốt ở đáy; số ngón (piano) trong vòng tròn riêng phía trên. Trước 2026-09-19 viết liền "Mi 3" nên
        // khách đọc thành "Mi quãng tám 3" trong khi 3 là số ngón.
        if (rh > 22 && width > 16) {
          ctx.fillStyle = "rgba(16,14,12,0.85)";
          ctx.font = "600 11px var(--font-be-vietnam), system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "alphabetic";
          ctx.fillText(solfegeName(n.midi), x + width / 2, yBottom - 7);
          if (bend && rh > 38) {
            ctx.font = "600 9px var(--font-be-vietnam), system-ui, sans-serif";
            ctx.fillText("nhấn", x + width / 2, yBottom - 20);
          }
          if (p.showFinger && n.finger && rh > 40) {
            const cx = x + width / 2;
            const cy = yBottom - 27;
            ctx.beginPath();
            ctx.arc(cx, cy, 8, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(255,255,255,0.92)";
            ctx.fill();
            ctx.fillStyle = "rgba(16,14,12,0.9)";
            ctx.font = "700 10px var(--font-be-vietnam), system-ui, sans-serif";
            ctx.textBaseline = "middle";
            ctx.fillText(String(n.finger), cx, cy + 0.5);
            ctx.textBaseline = "alphabetic";
          }
        }
        ctx.globalAlpha = 1;

        if (status === "hit" && !seenHit.has(n.id)) {
          seenHit.add(n.id);
          bursts.push({ x: x + width / 2, start: performance.now(), color: COLORS.hit[0] });
        }
      }

      // Vạch đánh
      const glow = ctx.createLinearGradient(0, h - 26, 0, h);
      glow.addColorStop(0, "rgba(212,165,90,0)");
      glow.addColorStop(1, "rgba(212,165,90,0.4)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, h - 26, w, 26);
      ctx.fillStyle = "rgba(17,22,52,0.92)";  // chữ tên nốt trên nền sáng
      ctx.fillRect(0, h - 2, w, 2);

      // Hiệu ứng nổ sáng khi đánh trúng
      const nowMs = performance.now();
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        const age = (nowMs - b.start) / 450;
        if (age >= 1) {
          bursts.splice(i, 1);
          continue;
        }
        const r = 8 + age * 42;
        const g = ctx.createRadialGradient(b.x, h, 0, b.x, h, r);
        g.addColorStop(0, `rgba(79,191,177,${0.9 * (1 - age)})`);
        g.addColorStop(1, "rgba(79,191,177,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, h, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [statusRef]);

  return <canvas ref={canvasRef} className="block w-full" style={{ height }} />;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, h / 2, w / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

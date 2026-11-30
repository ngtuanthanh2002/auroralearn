"use client";

import { useEffect, useRef, useState } from "react";
import { lessonMusicXml, type StaffFigureDef } from "@/lib/lessons/musicxml";

/**
 * Hình khuông nhạc cho Học cơ bản, vẽ bằng OpenSheetMusicDisplay (tải động, chỉ khi bước có hình này) từ MusicXML
 * do `lessonMusicXml` dựng. Khách 2026-11-22: "chỗ giới thiệu nốt thì nên để hình bảng sheet nốt nhạc để họ phân biệt".
 * Dùng OSMD thay vì tự vẽ để khóa Sol, khóa Fa, dòng kẻ phụ và hình nốt đúng chuẩn in ấn.
 */
export function StaffFigure({ def, className = "" }: { def: StaffFigureDef; className?: string }) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const xml = lessonMusicXml(def);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let cancelled = false;
    let osmd: { clear: () => void } | null = null;
    setStatus("loading");
    (async () => {
      try {
        const { OpenSheetMusicDisplay } = await import("opensheetmusicdisplay");
        if (cancelled) return;
        box.innerHTML = "";
        const inst = new OpenSheetMusicDisplay(box, {
          autoResize: true,
          drawTitle: false,
          drawSubtitle: false,
          drawComposer: false,
          drawPartNames: false,
          drawMeasureNumbers: false,
          drawingParameters: "compacttight",
        });
        osmd = inst;
        await inst.load(xml);
        if (cancelled) return;
        inst.render();
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
      try {
        osmd?.clear();
      } catch {
        /* OSMD đã bị gỡ */
      }
    };
  }, [xml]);

  return (
    <div className={`relative ${className}`} data-testid="staff-figure" data-status={status}>
      {status === "loading" && <div className="absolute inset-0 animate-pulse rounded-lg bg-surface-2" aria-hidden />}
      {status === "error" && (
        <p className="absolute inset-0 flex items-center justify-center text-xs text-ink-muted">Không vẽ được khuông nhạc trên trình duyệt này.</p>
      )}
      <div ref={boxRef} className={`min-h-28 w-full ${status === "ready" ? "" : "invisible"}`} aria-label="Khuông nhạc minh họa" role="img" />
    </div>
  );
}

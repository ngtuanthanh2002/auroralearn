"use client";

import { Timer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getMetronome } from "@/lib/audio/metronome";
import { getPianoSampler } from "@/lib/audio/pianoSampler";
import { getInputBus } from "@/lib/input/sharedBus";
import { estimateLatency, type LatencyEstimate } from "@/lib/practice/latencyCalibration";
import { loadLatencyOffset, saveLatencyOffset } from "@/lib/practice/latencyStore";

const CLICKS = 12;
const BEAT = 0.5;
const LEAD_IN = 1;
/** MAD lớn hơn ngưỡng này → nhấn chưa đều, đề nghị đo lại. Giá trị khởi điểm. */
const MAX_MAD = 0.03;

export function LatencyCalibrator() {
  const [saved, setSaved] = useState(() => loadLatencyOffset());
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState(-1);
  const [result, setResult] = useState<LatencyEstimate | null | "fail">(null);
  const cleanupRef = useRef<() => void>(() => {});

  useEffect(() => () => cleanupRef.current(), []);

  const run = async () => {
    await getPianoSampler().init();
    setResult(null);
    setRunning(true);
    const startWall = performance.now() / 1000 + LEAD_IN;
    const clickTimes = Array.from({ length: CLICKS }, (_, i) => startWall + i * BEAT);
    const nowWall = performance.now() / 1000;
    clickTimes.forEach((t, i) => getMetronome().click(i % 4 === 0, t - nowWall));

    const taps: number[] = [];
    const unsub = getInputBus().subscribe((ev) => {
      if (ev.type === "noteon") taps.push(ev.time);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        taps.push(performance.now() / 1000);
      }
    };
    window.addEventListener("keydown", onKey);

    const timers: ReturnType<typeof setTimeout>[] = clickTimes.map((t, i) => setTimeout(() => setBeat(i), (t - nowWall) * 1000));
    const endTimer = setTimeout(() => {
      finish();
    }, (clickTimes[CLICKS - 1] - nowWall + BEAT) * 1000);

    const finish = () => {
      cleanup();
      setRunning(false);
      setBeat(-1);
      setResult(estimateLatency(taps, clickTimes, BEAT) ?? "fail");
    };
    const cleanup = () => {
      unsub();
      window.removeEventListener("keydown", onKey);
      timers.forEach(clearTimeout);
      clearTimeout(endTimer);
    };
    cleanupRef.current = cleanup;
  };

  const accept = (r: LatencyEstimate) => {
    saveLatencyOffset(r.offset);
    setSaved(r.offset);
  };

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold">
            <Timer className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
            Hiệu chỉnh độ trễ
          </p>
          <p className="text-xs text-ink-muted">
            Nhấn phím bất kỳ (hoặc Space) đúng lúc nghe tiếng “tích”. Hiện tại: <b className="text-ink">{Math.round(saved * 1000)} ms</b>
          </p>
        </div>
        <button
          onClick={run}
          disabled={running}
          className="rounded-full bg-mint px-3 py-1.5 text-sm font-semibold text-brand transition hover:bg-mint-hover disabled:opacity-50"
        >
          {running ? "Đang đo…" : "Bắt đầu đo"}
        </button>
      </div>
      {running && (
        <div className="mt-3 flex gap-1.5">
          {Array.from({ length: CLICKS }, (_, i) => (
            <span
              key={i}
              className={`h-3 flex-1 rounded-full transition ${i === beat ? "scale-y-150 bg-mint" : i < beat ? "bg-surface-20" : "bg-surface-2"}`}
            />
          ))}
        </div>
      )}
      {result === "fail" && <p className="mt-3 text-xs text-amber-700">Chưa đủ lần nhấn hợp lệ (cần ≥ 6 lần gần tiếng tích). Hãy thử lại.</p>}
      {result && result !== "fail" && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span>
            Đo được <b>{Math.round(result.offset * 1000)} ms</b> · độ lệch ±{Math.round(result.mad * 1000)} ms · {result.used} lần hợp lệ
          </span>
          {result.mad <= MAX_MAD ? (
            <button onClick={() => accept(result)} className="rounded-lg bg-emerald-400 px-3 py-1 text-xs font-bold text-stone-950">
              Lưu giá trị này
            </button>
          ) : (
            <span className="text-xs text-amber-700">Nhấn chưa đều - nên đo lại.</span>
          )}
        </div>
      )}
    </div>
  );
}

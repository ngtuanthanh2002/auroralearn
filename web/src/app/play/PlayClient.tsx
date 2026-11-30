"use client";

import { Camera } from "lucide-react";
import { useMemo, useState } from "react";
import { CameraPanel } from "@/components/camera/CameraPanel";
import { VietnameseInstrument } from "@/components/instruments/VietnameseInstrument";
import { NowPlaying } from "@/components/piano/NowPlaying";
import { PianoKeyboard } from "@/components/piano/PianoKeyboard";
import { InputSourceButtons } from "@/components/practice/InputSourceButtons";
import { KeyHintsRange, KeyHintsToggle, useKeyboardMapSync } from "@/components/practice/KeyHintsToggle";
import { LatencyCalibrator } from "@/components/practice/LatencyCalibrator";
import { useInstrumentSound } from "@/hooks/useInstrumentSound";
import { useInstrumentTuning } from "@/hooks/useInstrumentTuning";
import { usePianoEngine } from "@/hooks/usePianoEngine";
import { buildLanes } from "@/lib/instruments/vietnamese";
import { buildKeyboardLayout, buildLaneLayout, type NoteLabelStyle } from "@/lib/music/notes";
import { usePianoStore } from "@/lib/state/pianoStore";
import { PageHero } from "@/components/layout/PageHero";
import { PAGE_HERO } from "@/lib/pageHeroes";

const RANGES = [
  { id: "2oct", label: "2 quãng tám", low: 48, high: 72 },
  { id: "3oct", label: "3 quãng tám", low: 48, high: 84 },
  { id: "5oct", label: "5 quãng tám", low: 36, high: 96 },
  { id: "88", label: "88 phím", low: 21, high: 108 },
] as const;

const LABELS: { id: NoteLabelStyle; label: string }[] = [
  { id: "both", label: "Đô · C4" },
  { id: "vi", label: "Đô Rê Mi" },
  { id: "letter", label: "C D E" },
  { id: "none", label: "Ẩn" },
];

export default function PlayClient() {
  const [instrument, setInstrument] = useState<"piano" | "dan-tranh" | "dan-nguyet">("piano");
  const folk = instrument === "piano" ? null : instrument;
  // Đàn dân tộc: tiếng đàn phát cho mọi nguồn (chuột, camera, MIDI); tắt tiếng piano để không kêu hai tiếng chồng nhau.
  const { audioReady, audioLoading, audioError } = usePianoEngine({ sound: folk === null });
  useInstrumentSound(folk);
  const inst = useInstrumentTuning(folk);
  const instSpec = inst?.spec ?? null;
  const instTuning = inst?.tuning ?? null;
  const lanes = useMemo(() => (instSpec && instTuning ? buildLanes(instSpec, instTuning) : null), [instSpec, instTuning]);
  const labelStyle = usePianoStore((s) => s.labelStyle);
  const setLabelStyle = usePianoStore((s) => s.setLabelStyle);
  const [rangeId, setRangeId] = useState<(typeof RANGES)[number]["id"]>("3oct");
  const range = RANGES.find((r) => r.id === rangeId)!;
  const layout = useMemo(() => buildKeyboardLayout(range.low, range.high), [range.low, range.high]);
  const [showCamera, setShowCamera] = useState(false);
  const laneLayout = useMemo(() => (lanes ? buildLaneLayout(lanes.map((l) => l.midi)) : null), [lanes]);
  // Bàn phím máy tính: piano thì phím Z = nốt Đô đầu tiên của dải đang hiện; đàn dân tộc thì mỗi phím một làn.
  const laneKeys = useMemo(() => (lanes ? lanes.filter((l) => l.kind !== "out").map((l) => l.midi) : null), [lanes]);
  useKeyboardMapSync(Math.ceil(range.low / 12) * 12, laneKeys);

  return (
    <>
    <PageHero
      {...PAGE_HERO.play}
      actions={
        <span
          role="status"
          className={`sticker rotate-[-2deg] ${audioError ? "bg-pink" : audioReady ? "bg-mint" : "bg-sun"}`}
        >
          {audioError
            ? `Không bật được âm thanh: ${audioError}`
            : audioLoading
              ? "Đang tải âm thanh…"
              : audioReady
                ? "Âm thanh sẵn sàng"
                : "Nhấn phím bất kỳ để bật âm thanh"}
        </span>
      }
    />
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-5 py-6">
      {/* Hai tầng: "Hiển thị" (nhạc cụ, nhãn nốt, phạm vi) và "Chơi bằng" (nguồn nhập), nút trong mỗi tầng cùng cỡ. */}
      <div className="card flex flex-col">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-5 px-5 py-5 md:px-7">
          <Segmented
            label="Nhạc cụ"
            options={[
              { id: "piano", label: "Piano" },
              { id: "dan-tranh", label: "Đàn tranh" },
              { id: "dan-nguyet", label: "Đàn nguyệt" },
            ] as const}
            value={instrument}
            onChange={setInstrument}
          />
          <Segmented label="Nhãn nốt" options={LABELS} value={labelStyle} onChange={setLabelStyle} />
          {instrument === "piano" && (
            <Segmented label="Phạm vi" options={RANGES.map((r) => ({ id: r.id, label: r.label }))} value={rangeId} onChange={setRangeId} />
          )}
        </div>
        <div className="flex flex-col gap-3 border-t-2 border-dashed border-brand/20 px-5 py-5 md:px-7">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-brand">Chơi bằng</span>
          <div className="flex flex-wrap items-center gap-2">
            <InputSourceButtons />
            <KeyHintsToggle rangeHint={false} />
            <button
              onClick={() => setShowCamera((v) => !v)}
              aria-pressed={showCamera}
              className={`toggle ${showCamera ? "toggle-on" : ""}`}
            >
              <Camera className="size-4" aria-hidden />
              {showCamera ? "Ẩn camera" : "Camera nhận ngón tay"}
            </button>
          </div>
          <KeyHintsRange className="flex items-start gap-1.5 text-xs leading-relaxed text-ink-muted" />
        </div>
      </div>

      {/* Camera ngay trên bàn phím để thấy phím sáng khi ngón tay đặt lên (đã đo độ chính xác trên piano) */}
      {showCamera && (
        <CameraPanel
          key={instrument}
          layout={laneLayout ?? layout}
          allowedModes={folk ? ["air"] : undefined}
          instrumentName={inst?.spec.name}
        />
      )}

      {instrument === "piano" ? (
        <div className="card bg-linear-to-b from-grape-soft to-white px-4 pb-5 pt-28 md:px-6">
          <PianoKeyboard key={rangeId} lowMidi={range.low} highMidi={range.high} height={rangeId === "88" ? 150 : 200} />
        </div>
      ) : (
        inst && lanes && <VietnameseInstrument inst={inst} lanes={lanes} />
      )}

      <NowPlaying />

      <LatencyCalibrator />
    </div>
    </>
  );
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex min-w-0 max-w-full flex-col gap-1.5">
      <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-brand">{label}</span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-full border-2 border-brand bg-white p-1 shadow-[3px_3px_0_var(--brand)]">
        {options.map((o) => (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            aria-pressed={value === o.id}
            className={`h-8 whitespace-nowrap rounded-full px-3.5 text-sm font-extrabold transition ${
              value === o.id ? "bg-sun text-brand ring-2 ring-brand" : "text-ink-muted hover:bg-grape-soft hover:text-brand"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

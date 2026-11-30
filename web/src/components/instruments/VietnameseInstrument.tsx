"use client";

import { useEffect, useMemo, useState } from "react";
import type { InstrumentTuning } from "@/hooks/useInstrumentTuning";
import { sampledRange } from "@/lib/audio/instrumentSampler";
import { allPositions, bestTuning, DAN_TRANH_STRING_COUNTS, pitchRange, type Lane } from "@/lib/instruments/vietnamese";
import { keyHintMap } from "@/lib/input/computerKeyboard";
import { getInputBus } from "@/lib/input/sharedBus";
import { nowSeconds } from "@/lib/input/types";
import { formatNoteLabel, letterName, solfegeName } from "@/lib/music/notes";
import { TECHNIQUE_LABELS } from "@/lib/input/technique";
import { useInputSourceStore } from "@/lib/state/inputSourceStore";
import { useKeyboardMapStore } from "@/lib/state/keyboardMapStore";
import { useTechniqueStore } from "@/lib/state/techniqueStore";
import { usePianoStore } from "@/lib/state/pianoStore";

/**
 * Đàn tranh và đàn nguyệt trên màn hình.
 *
 * Bố cục (sửa theo phản hồi khách 19.09.26: nốt rơi "ra ngoài", không khớp với dây bên dưới):
 * - `InstrumentLaneStrip`: một dải LÀN ĐỀU NHAU theo cao độ tăng dần (`buildLanes`), dùng CHUNG bố cục với nốt rơi và
 *   khung camera nên nốt rơi xuống đúng dây/phím. Nốt của bài không có sẵn trên đàn có làn "nhấn" riêng (ghi rõ nhấn
 *   từ dây nào, bao nhiêu nửa cung) thay vì biến mất.
 * - `InstrumentControls`: chọn số dây, cách lên dây, chỉnh từng dây, sơ đồ phím (đàn nguyệt), cảnh báo và gợi ý.
 * Gảy chỉ đẩy nốt vào `InputBus`; tiếng đàn do `useInstrumentSound` phát cho mọi nguồn (chuột, camera, MIDI).
 */

const RELEASE_MS = 700;

/**
 * Hẹn nhả nốt DÙNG CHUNG cho mọi nơi gảy (dải làn, sơ đồ phím đàn nguyệt): nếu mỗi nơi giữ bộ hẹn giờ riêng thì gảy cùng
 * một nốt ở hai nơi liên tiếp vẫn bị InputBus bỏ qua.
 */
const releaseTimers = new Map<number, ReturnType<typeof setTimeout>>();

/** Gảy một nốt: đẩy vào bus (chấm điểm, tiếng đàn do useInstrumentSound phát); dây tự tắt nên hẹn nhả sau RELEASE_MS. */
function strum(midi: number) {
  // Gảy lại dây còn đang "giữ" (chưa tới hẹn nhả): phải nhả trước, vì InputBus bỏ qua noteon của nốt đang giữ. Trước
  // 2026-09-19 lần gảy thứ hai trong vòng 700 ms bị nuốt mất (không chấm, kẹt ở hai nốt Đô liền nhau của Ode to Joy).
  const bus = getInputBus();
  const prev = releaseTimers.get(midi);
  if (prev) {
    clearTimeout(prev);
    releaseTimers.delete(midi);
    bus.emit({ type: "noteoff", midi, velocity: 0, time: nowSeconds(), source: "pointer" });
  }
  bus.emit({ type: "noteon", midi, velocity: 0.85, time: nowSeconds(), source: "pointer" });
  releaseTimers.set(
    midi,
    setTimeout(() => {
      releaseTimers.delete(midi);
      getInputBus().emit({ type: "noteoff", midi, velocity: 0, time: nowSeconds(), source: "pointer" });
    }, RELEASE_MS),
  );
}

/** Vị trí chơi của một làn, dạng ngắn: đàn tranh "dây 5"; đàn nguyệt "D1·buông", "D1·P3"; nốt nhấn "nhấn D1·P4 +2". */
function laneWhere(lane: Lane, fretted: boolean): string {
  const src = lane.source;
  if (!src) return "không chơi được";
  const at = fretted ? `D${src.string + 1}·${src.fret === 0 ? "buông" : `P${src.fret}`}` : `dây ${src.string + 1}`;
  return lane.kind === "bend" ? `nhấn ${at} +${src.bend}` : at;
}

/** Dải làn thẳng hàng với nốt rơi / camera. Bấm (chạm) một làn để gảy. */
export function InstrumentLaneStrip({ inst, lanes, height = 132 }: { inst: InstrumentTuning; lanes: readonly Lane[]; height?: number }) {
  const guide = usePianoStore((s) => s.guide);
  const active = usePianoStore((s) => s.active);
  const hover = usePianoStore((s) => s.hover);
  const fretted = inst.spec.kind === "fretted";
  const showHints = useKeyboardMapStore((s) => s.showHints);
  const keyTargets = useKeyboardMapStore((s) => s.targets);
  const hints = useMemo(() => (showHints && keyTargets ? keyHintMap(0, keyTargets) : {}), [showHints, keyTargets]);

  return (
    <div
      data-testid="instrument-lanes"
      className="grid rounded-b-xl bg-stage"
      style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(0, 1fr))`, height }}
    >
      {lanes.map((lane) => {
        const isActive = lane.midi in active;
        const isGuide = lane.midi in guide;
        const hov = hover[lane.midi];
        const out = lane.kind === "out";
        return (
          <button
            key={lane.midi}
            data-midi={lane.midi}
            data-kind={lane.kind}
            data-active={isActive ? "true" : "false"}
            data-guide={isGuide ? "true" : "false"}
            disabled={out}
            onPointerDown={() => strum(lane.midi)}
            title={`${formatNoteLabel(lane.midi, "both")} - ${laneWhere(lane, fretted)}`}
            aria-label={`${solfegeName(lane.midi)} ${letterName(lane.midi)}, ${laneWhere(lane, fretted)}`}
            className={`relative flex min-w-0 flex-col items-center justify-end gap-0.5 border-r border-white/10 px-0.5 pb-1.5 text-center transition last:border-r-0 disabled:cursor-not-allowed ${
              isActive ? "bg-mint/35" : isGuide ? "bg-mint/20" : "hover:bg-white/10"
            } ${lane.kind === "bend" ? "bg-[repeating-linear-gradient(135deg,rgba(255,255,255,0.06)_0_6px,transparent_6px_12px)]" : ""} ${
              hov ? "outline-2 -outline-offset-2 outline-mint" : ""
            }`}
          >
            {/* Dây: vạch dọc giữa làn, dày lên khi đang kêu; làn nhấn vẽ nét đứt */}
            <span
              aria-hidden
              className={`absolute inset-y-0 left-1/2 -translate-x-1/2 ${
                lane.kind === "bend"
                  ? "border-l-2 border-dashed border-amber-300/70"
                  : out
                    ? "w-px bg-white/10"
                    : isActive
                      ? "w-[3px] bg-mint"
                      : isGuide
                        ? "w-[2px] bg-mint/80"
                        : "w-px bg-white/40"
              }`}
            />
            {hints[lane.midi] && (
              <span
                data-testid="key-hint"
                aria-hidden
                className={`relative z-10 rounded bg-white/90 px-1 text-[10px] font-bold leading-4 text-stone-900 ${hov ? "" : "mb-auto mt-1"}`}
              >
                {hints[lane.midi]}
              </span>
            )}
            {hov && (
              <span className="relative z-10 mb-auto mt-1 flex size-5 items-center justify-center rounded-full bg-mint text-[10px] font-bold text-stage">
                {hov.finger}
              </span>
            )}
            <span
              className={`relative z-10 rounded px-0.5 text-[11px] font-semibold leading-tight ${
                isActive || isGuide ? "bg-stage text-mint" : out ? "text-on-stage-muted" : "bg-stage text-on-stage"
              }`}
            >
              {solfegeName(lane.midi)}
            </span>
            <span className="relative z-10 bg-stage text-[9px] leading-tight text-on-stage-muted">{letterName(lane.midi)}</span>
            <span
              className={`relative z-10 hidden bg-stage text-[9px] leading-tight sm:block ${lane.kind === "bend" ? "text-amber-300" : "text-on-stage-muted"}`}
            >
              {laneWhere(lane, fretted)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Chọn số dây / cách lên dây, chỉnh từng dây, sơ đồ phím, cảnh báo nốt phải nhấn và gợi ý cách lên dây. */
export function InstrumentControls({ inst, lanes, songMidis = [] }: { inst: InstrumentTuning; lanes: readonly Lane[]; songMidis?: readonly number[] }) {
  const { spec, tuning, instrument } = inst;
  const [editing, setEditing] = useState(false);
  const [last, setLast] = useState<number | null>(null);
  const guide = usePianoStore((s) => s.guide);
  const active = usePianoStore((s) => s.active);

  // Nốt vừa chơi (mọi nguồn: chuột, camera, MIDI)
  useEffect(
    () =>
      getInputBus().subscribe((ev) => {
        if (ev.type === "noteon") setLast(ev.midi);
      }),
    [],
  );

  const range = pitchRange(spec, tuning);
  const ngoaiMau = useMemo(() => {
    const sr = sampledRange(instrument);
    if (!sr) return 0;
    return tuning.openMidi.filter((m) => m < sr.low || m > sr.high).length;
  }, [instrument, tuning]);
  const laneByMidi = useMemo(() => new Map(lanes.map((l) => [l.midi, l])), [lanes]);
  const songBends = useMemo(() => {
    const set = new Set(songMidis);
    return lanes.filter((l) => l.kind !== "string" && set.has(l.midi));
  }, [lanes, songMidis]);
  const suggestion = useMemo(() => {
    if (songMidis.length === 0 || songBends.length === 0 || inst.custom) return null;
    const best = bestTuning(spec, spec.tunings, songMidis);
    return best && best.tuning.id !== tuning.id && best.ratio > 0 ? best : null;
  }, [songMidis, songBends.length, inst.custom, spec, tuning.id]);
  const lastLane = last !== null ? laneByMidi.get(last) : undefined;
  const micOn = useInputSourceStore((s) => s.micOn);
  const heard = useTechniqueStore((s) => s.last);

  return (
    <div className="flex flex-col gap-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-ink">{spec.name}</span>
          <span className="text-ink-muted">
            Tầm âm {letterName(range.low)} đến {letterName(range.high)} · {tuning.openMidi.length} dây
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {spec.kind === "zither" && (
            <label className="flex items-center gap-2 text-ink-muted">
              Số dây
              <select
                value={inst.stringCount}
                onChange={(e) => inst.setStringCount(Number(e.target.value))}
                className="rounded-xl border border-line bg-surface px-2.5 py-1.5 text-sm text-ink outline-none focus:border-brand/60"
              >
                {DAN_TRANH_STRING_COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n} dây{n === 17 ? " (chuẩn hiện nay)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex items-center gap-2 text-ink-muted">
            Cách lên dây
            <select
              value={inst.preset.id}
              onChange={(e) => inst.selectTuning(e.target.value)}
              className="rounded-xl border border-line bg-surface px-2.5 py-1.5 text-sm text-ink outline-none focus:border-brand/60"
            >
              {spec.tunings.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {songBends.length > 0 && (
        <div data-testid="instrument-bend-note" className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
          <p>
            Cách lên dây này KHÔNG có sẵn {songBends.length} nốt của bài:{" "}
            {songBends.map((l, i) => (
              <span key={l.midi}>
                {i > 0 && ", "}
                <strong>
                  {solfegeName(l.midi)} {letterName(l.midi)}
                </strong>{" "}
                ({l.kind === "out" ? "không chơi được: thấp hơn dây trầm nhất hoặc phải nhấn quá 1,5 cung" : laneWhere(l, spec.kind === "fretted")})
              </span>
            ))}
            . Các nốt này có làn gạch chéo riêng; trên đàn thật phải gảy dây ghi kèm rồi dùng tay trái nhấn dây NÂNG lên
            đúng số nửa cung (nhấn được tối đa 1,5 cung).
          </p>
          {suggestion && (
            <p className="mt-1">
              <button
                onClick={() => inst.selectTuning(suggestion.tuning.id)}
                className="font-semibold text-brand underline underline-offset-2"
              >
                Chuyển sang {suggestion.tuning.name}
              </button>{" "}
              để chơi được {Math.round(suggestion.ratio * 100)}% nốt của bài mà không cần nhấn.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-ink-muted">{tuning.note}</p>
        <div className="flex items-center gap-2">
          <button onClick={() => setEditing((v) => !v)} className="rounded-full border border-line px-2.5 py-1 text-ink hover:bg-surface-2">
            {editing ? "Xong" : "Chỉnh từng dây"}
          </button>
          {inst.custom && (
            <button onClick={inst.resetCustom} className="text-ink-muted underline underline-offset-2 hover:text-brand">
              Về cách lên dây mẫu
            </button>
          )}
        </div>
      </div>
      {editing && (
        <div className="rounded-xl border border-line bg-surface-2 p-3">
          <p className="text-ink-muted">
            Hiệu chỉnh cao độ từng dây cho khớp cây đàn thật rồi bấm Xong. Nhạc truyền thống không quy định cao độ tuyệt
            đối, chỉ giữ đúng quan hệ quãng giữa các dây; thiết lập được lưu trên thiết bị này.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {tuning.openMidi.map((midi, i) => (
              <div key={i} className="flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-1">
                <span className="w-14 text-ink-muted">Dây {i + 1}</span>
                <button onClick={() => inst.shiftString(i, -1)} aria-label={`Hạ dây ${i + 1} nửa cung`} className="rounded px-1.5 text-ink hover:bg-surface-2">
                  -
                </button>
                <span className="w-16 text-center font-semibold text-ink">{letterName(midi)}</span>
                <button onClick={() => inst.shiftString(i, 1)} aria-label={`Nâng dây ${i + 1} nửa cung`} className="rounded px-1.5 text-ink hover:bg-surface-2">
                  +
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {spec.kind === "fretted" && (
        <FretMap inst={inst} guide={guide} active={active} onPluck={strum} />
      )}

      <p className="text-ink-muted">
        {instrument === "dan-tranh"
          ? "Tiếng đàn lấy từ mẫu âm thu thật (Versilian Community Sample Library, giấy phép CC0)."
          : "Âm sắc hiện mô phỏng bằng tổng hợp âm; sẽ thay bằng mẫu âm thu thật khi có bản thu từng dây."}
        {ngoaiMau > 0 && (
          <>
            {" "}
            Bộ mẫu chỉ thu tới {letterName(sampledRange(instrument)!.high)}, nên {ngoaiMau} dây cao nhất được dịch cao độ từ
            mẫu thấp hơn, âm sắc kém dần.
          </>
        )}
      </p>
      <p className="text-ink-muted">
        {lastLane ? (
          <>
            Vừa chơi <span className="font-semibold text-ink">{formatNoteLabel(lastLane.midi, "both")}</span> ·{" "}
            {laneWhere(lastLane, spec.kind === "fretted")}
          </>
        ) : last !== null ? (
          <>
            Vừa chơi <span className="font-semibold text-ink">{formatNoteLabel(last, "both")}</span> (không có trên đàn với cách lên dây này)
          </>
        ) : (
          "Chạm vào dây để gảy."
        )}
      </p>
      {micOn && heard && (
        <p data-testid="technique-heard" className="text-ink-muted">
          Micro nghe:{" "}
          <span className="font-semibold text-ink">
            {heard.technique === "nhan-len" || heard.technique === "nhan-xuong"
              ? `${TECHNIQUE_LABELS[heard.technique]} từ ${formatNoteLabel(heard.midiStart, "vi")} ${letterName(heard.midiStart)} tới ${formatNoteLabel(heard.midiEnd, "vi")} ${letterName(heard.midiEnd)} (${heard.features.bend > 0 ? "+" : ""}${heard.features.bend.toFixed(1)} nửa cung)`
              : `${formatNoteLabel(heard.midiEnd, "vi")} ${letterName(heard.midiEnd)} · ${TECHNIQUE_LABELS[heard.technique]}`}
          </span>
          . Nhận xét kỹ thuật chỉ để tham khảo: đo trên bản thu đàn tranh Trung Quốc (cùng họ), nhận đúng khoảng 4-6 trên 10
          nốt, chưa dùng để chấm điểm.
        </p>
      )}
    </div>
  );
}

/** Đàn nguyệt: sơ đồ 2 dây x các phím (vị trí bấm thật), để đối chiếu với dải làn. */
function FretMap({
  inst,
  guide,
  active,
  onPluck,
}: {
  inst: InstrumentTuning;
  guide: Record<number, unknown>;
  active: Record<number, unknown>;
  onPluck: (midi: number) => void;
}) {
  const { spec, tuning } = inst;
  if (spec.kind !== "fretted") return null;
  const guidePos = new Set<string>();
  for (const m of Object.keys(guide).map(Number)) for (const p of allPositions(spec, tuning, m)) guidePos.add(`${p.string}:${p.fret}`);
  return (
    <details className="rounded-xl border border-line">
      <summary className="cursor-pointer select-none px-3 py-2 font-semibold text-ink">Sơ đồ phím đàn nguyệt (vị trí bấm trên cần đàn)</summary>
      <p className="px-3 text-ink-muted">
        Phím tre chia theo thang ngũ cung tính từ dây buông. Khoảng cách phím ở đây là giá trị quy ước; giảng viên hiệu
        chỉnh lại được khi có số đo của cây đàn thật.
      </p>
      <div className="m-2 overflow-x-auto rounded-xl bg-stage p-3">
        <table className="w-full min-w-150 border-separate border-spacing-1">
          <thead>
            <tr>
              <th className="w-16 text-left text-[10px] font-medium uppercase tracking-wider text-on-stage-muted">Dây</th>
              {spec.fretOffsets.map((_, f) => (
                <th key={f} className="text-[10px] font-medium text-on-stage-muted">
                  {f === 0 ? "Buông" : f}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tuning.openMidi
              .map((_, s) => s)
              .reverse()
              .map((s) => (
                <tr key={s}>
                  <td className="text-xs text-on-stage">
                    Dây {s + 1}
                    <span className="ml-1 text-on-stage-muted">{letterName(tuning.openMidi[s])}</span>
                  </td>
                  {spec.fretOffsets.map((off, f) => {
                    const midi = tuning.openMidi[s] + off;
                    const isGuide = guidePos.has(`${s}:${f}`);
                    const isActive = midi in active;
                    return (
                      <td key={f}>
                        <button
                          onPointerDown={() => onPluck(midi)}
                          className={`w-full rounded-md px-1.5 py-2 text-center text-[11px] transition ${
                            isActive ? "bg-mint text-stage" : isGuide ? "bg-mint/30 text-on-stage" : "bg-white/5 text-on-stage-muted hover:bg-white/15"
                          }`}
                          aria-label={`Dây ${s + 1}, ${f === 0 ? "dây buông" : `phím ${f}`}, ${solfegeName(midi)} ${letterName(midi)}`}
                        >
                          {solfegeName(midi)}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Trang Chơi tự do: dải làn + phần điều khiển trong một thẻ. */
export function VietnameseInstrument({ inst, lanes }: { inst: InstrumentTuning; lanes: readonly Lane[] }) {
  return (
    <div className="card flex flex-col gap-4 p-4">
      <InstrumentControls inst={inst} lanes={lanes} />
      <InstrumentLaneStrip inst={inst} lanes={lanes} height={180} />
    </div>
  );
}

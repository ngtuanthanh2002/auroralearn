"use client";

import { useMemo, useState } from "react";
import {
  DAN_TRANH_STRING_COUNTS,
  danTranhTunings,
  INSTRUMENTS,
  type InstrumentId,
  type InstrumentSpec,
  type Tuning,
} from "@/lib/instruments/vietnamese";

/** Khóa lưu cao độ đã chỉnh: theo nhạc cụ và cách lên dây gốc. */
const tuningKey = (instrument: InstrumentId, presetId: string) => `aurora.tuning.${instrument}.${presetId}`;

function loadCustom(instrument: InstrumentId, presetId: string): number[] | null {
  try {
    const raw = localStorage.getItem(tuningKey(instrument, presetId));
    const parsed = raw ? (JSON.parse(raw) as number[]) : null;
    return Array.isArray(parsed) && parsed.every((n) => Number.isFinite(n)) ? parsed : null;
  } catch {
    return null;
  }
}

function saveCustom(instrument: InstrumentId, presetId: string, midis: number[] | null): void {
  try {
    if (midis) localStorage.setItem(tuningKey(instrument, presetId), JSON.stringify(midis));
    else localStorage.removeItem(tuningKey(instrument, presetId));
  } catch {
    /* localStorage bị chặn */
  }
}

interface TuningState {
  stringCount: number;
  tuningId: string;
  /** Cao độ do giáo viên chỉnh tay cho đúng cây đàn thật; null = dùng đúng cách lên dây mẫu. */
  custom: number[] | null;
}

function specFor(instrument: InstrumentId, stringCount: number): InstrumentSpec {
  const base = INSTRUMENTS[instrument];
  if (base.kind !== "zither" || instrument !== "dan-tranh") return base;
  return { ...base, stringCount, tunings: danTranhTunings(stringCount) };
}

function initialState(instrument: InstrumentId): TuningState {
  const spec = specFor(instrument, DAN_TRANH_STRING_COUNTS[0]);
  const tuningId = spec.tunings[0].id;
  return { stringCount: DAN_TRANH_STRING_COUNTS[0], tuningId, custom: loadCustom(instrument, tuningId) };
}

export interface InstrumentTuning {
  instrument: InstrumentId;
  spec: InstrumentSpec;
  /** Cách lên dây mẫu đang chọn. */
  preset: Tuning;
  /** Cách lên dây thực dùng (mẫu hoặc đã chỉnh tay). */
  tuning: Tuning;
  custom: number[] | null;
  stringCount: number;
  setStringCount: (n: number) => void;
  selectTuning: (presetId: string) => void;
  /** Nâng/hạ một dây nửa cung (giới hạn trong tầm nghe được). */
  shiftString: (index: number, delta: number) => void;
  resetCustom: () => void;
}

/**
 * Cách lên dây của đàn tranh / đàn nguyệt, đưa lên trang (Học bài, Chơi tự do) để nốt rơi, dải dây và camera dùng CHUNG
 * một bố cục làn. Trạng thái giữ riêng từng nhạc cụ; `instrument = null` (piano, guitar) trả về null.
 */
export function useInstrumentTuning(instrument: InstrumentId | null): InstrumentTuning | null {
  const [states, setStates] = useState<Partial<Record<InstrumentId, TuningState>>>({});
  // Trạng thái đầu (đọc cao độ đã chỉnh từ localStorage) chỉ tính một lần cho mỗi nhạc cụ.
  const initial = useMemo(() => (instrument ? initialState(instrument) : null), [instrument]);
  const st = instrument ? (states[instrument] ?? initial) : null;
  const stringCount = st?.stringCount ?? DAN_TRANH_STRING_COUNTS[0];
  const tuningId = st?.tuningId ?? "";
  const custom = st?.custom ?? null;
  // Giữ nguyên tham chiếu spec / tuning giữa các lần render để memo phía sau (làn, bố cục) không tính lại vô ích.
  const spec = useMemo(() => (instrument ? specFor(instrument, stringCount) : null), [instrument, stringCount]);
  const preset = spec ? (spec.tunings.find((t) => t.id === tuningId) ?? spec.tunings[0]) : null;
  const tuning = useMemo<Tuning | null>(
    () => (preset && custom ? { ...preset, id: `${preset.id}-custom`, name: `${preset.name} (đã chỉnh)`, openMidi: custom } : preset),
    [preset, custom],
  );
  if (!instrument || !st || !spec || !preset || !tuning) return null;
  const update = (next: TuningState) => setStates((s) => ({ ...s, [instrument]: next }));

  return {
    instrument,
    spec,
    preset,
    tuning,
    custom,
    stringCount,
    setStringCount: (n) => update({ ...st, stringCount: n, custom: null }),
    selectTuning: (presetId) => update({ ...st, tuningId: presetId, custom: loadCustom(instrument, presetId) }),
    shiftString: (index, delta) => {
      const next = [...tuning.openMidi];
      next[index] = Math.max(21, Math.min(108, next[index] + delta));
      saveCustom(instrument, preset.id, next);
      update({ ...st, custom: next });
    },
    resetCustom: () => {
      saveCustom(instrument, preset.id, null);
      update({ ...st, custom: null });
    },
  };
}

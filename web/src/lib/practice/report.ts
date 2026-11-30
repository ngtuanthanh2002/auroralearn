import type { ExpectedNote, PerformanceResult, PlayedNote } from "@/lib/scoring/matcher";
import type { Difficulty, Finger, Hand, SongNote } from "@/lib/song/types";
import type { InputSource } from "@/lib/input/types";

/** Chỉ số ô nhịp chứa thời điểm `time` (ô 0 nếu trước phách mạnh đầu tiên). */
export function barIndexAt(time: number, downbeats: readonly number[]): number {
  let lo = 0;
  let hi = downbeats.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (downbeats[mid] <= time + 1e-9) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export function barRange(bar: number, downbeats: readonly number[], songEnd: number): { start: number; end: number } {
  const start = downbeats[bar] ?? 0;
  const end = downbeats[bar + 1] ?? songEnd;
  return { start, end };
}

export interface WeakBar {
  bar: number;
  start: number;
  end: number;
  errors: number;
  total: number;
}

/** Các ô nhịp nhiều lỗi nhất (thiếu + sai cao độ), sắp theo số lỗi rồi tỉ lệ lỗi. */
export function findWeakBars(
  expected: readonly ExpectedNote[],
  result: PerformanceResult,
  downbeats: readonly number[],
  songEnd: number,
  topN = 2,
): WeakBar[] {
  if (downbeats.length === 0) return [];
  const bad = new Set([...result.missedIds, ...result.wrong.map((w) => w.expectedId)]);
  const stats = new Map<number, { errors: number; total: number }>();
  for (const n of expected) {
    const bar = barIndexAt(n.start, downbeats);
    const s = stats.get(bar) ?? { errors: 0, total: 0 };
    s.total++;
    if (bad.has(n.id)) s.errors++;
    stats.set(bar, s);
  }
  return [...stats.entries()]
    .filter(([, s]) => s.errors > 0)
    .sort((a, b) => b[1].errors - a[1].errors || b[1].errors / b[1].total - a[1].errors / a[1].total || a[0] - b[0])
    .slice(0, topN)
    .map(([bar, s]) => ({ bar, ...barRange(bar, downbeats, songEnd), ...s }));
}

/** Payload POST /api/sessions - hợp đồng với server (xem CLAUDE.md / server README). */
export interface SessionNoteEvent {
  kind: "hit" | "wrong" | "missed" | "extra";
  expectedId: string | null;
  expectedMidi: number | null;
  expectedStart: number | null;
  playedMidi: number | null;
  playedTime: number | null;
  offset: number | null;
  hand: Hand | null;
  suggestedFinger: Finger | null;
  detectedFinger: Finger | null;
}

/**
 * Sự kiện một nốt ở chế độ CHỜ NỐT: nốt được chấp nhận là "hit" nếu bấm đúng ngay (không bấm sai lần nào kể từ khi tới
 * lượt nhóm nốt đó), ngược lại là "wrong". Không có "missed": ở chế độ chờ, nốt chưa tới lượt không phải nốt bị sót.
 * Trước 2026-09-19 chế độ chờ không ghi nốt đã chơi nên MỌI nốt bị gửi là "missed" -> trang Tiến độ báo 0% (khách báo).
 */
export function waitNoteEvent(
  note: SongNote,
  playedMidi: number,
  playedTime: number,
  firstTry: boolean,
  detectedFinger: Finger | null,
): SessionNoteEvent {
  return {
    kind: firstTry ? "hit" : "wrong",
    expectedId: note.id,
    expectedMidi: note.midi,
    expectedStart: note.start,
    playedMidi,
    playedTime,
    offset: null,
    hand: note.hand ?? null,
    suggestedFinger: note.finger ?? null,
    detectedFinger,
  };
}

export interface SessionPayload {
  songId: string;
  difficulty: Difficulty;
  mode: "wait" | "play";
  tempoFactor: number;
  hand: "both" | "left" | "right";
  inputSource: InputSource;
  startedAt: string;
  durationSec: number;
  rangeStart: number;
  rangeEnd: number;
  result: {
    overall: number;
    noteAccuracy: number;
    precision: number;
    f1: number;
    timing: PerformanceResult["timing"];
  };
  noteEvents: SessionNoteEvent[];
}

export interface PlayedDetail extends PlayedNote {
  source: InputSource;
  detectedFinger?: Finger;
}

export function buildSessionNoteEvents(expected: readonly SongNote[], played: readonly PlayedDetail[], result: PerformanceResult): SessionNoteEvent[] {
  const byId = new Map(expected.map((n) => [n.id, n]));
  const events: SessionNoteEvent[] = [];
  for (const h of result.hits) {
    const e = byId.get(h.expectedId)!;
    const p = played[h.playedIndex];
    events.push({
      kind: "hit",
      expectedId: e.id,
      expectedMidi: e.midi,
      expectedStart: e.start,
      playedMidi: p.midi,
      playedTime: p.time,
      offset: h.offset,
      hand: e.hand ?? null,
      suggestedFinger: e.finger ?? null,
      detectedFinger: p.detectedFinger ?? null,
    });
  }
  for (const w of result.wrong) {
    const e = byId.get(w.expectedId)!;
    const p = played[w.playedIndex];
    events.push({
      kind: "wrong",
      expectedId: e.id,
      expectedMidi: e.midi,
      expectedStart: e.start,
      playedMidi: p.midi,
      playedTime: p.time,
      offset: w.offset,
      hand: e.hand ?? null,
      suggestedFinger: e.finger ?? null,
      detectedFinger: p.detectedFinger ?? null,
    });
  }
  for (const id of result.missedIds) {
    const e = byId.get(id)!;
    events.push({
      kind: "missed",
      expectedId: e.id,
      expectedMidi: e.midi,
      expectedStart: e.start,
      playedMidi: null,
      playedTime: null,
      offset: null,
      hand: e.hand ?? null,
      suggestedFinger: e.finger ?? null,
      detectedFinger: null,
    });
  }
  for (const j of result.extraIndices) {
    const p = played[j];
    events.push({
      kind: "extra",
      expectedId: null,
      expectedMidi: null,
      expectedStart: null,
      playedMidi: p.midi,
      playedTime: p.time,
      offset: null,
      hand: null,
      suggestedFinger: null,
      detectedFinger: p.detectedFinger ?? null,
    });
  }
  return events;
}

/** Nguồn input dùng nhiều nhất trong buổi tập. */
export function dominantSource(played: readonly PlayedDetail[]): InputSource {
  return dominantSourceOf(played.map((p) => p.source));
}

/** Nguồn nhập dùng nhiều nhất; danh sách rỗng → "pointer". */
export function dominantSourceOf(sources: readonly InputSource[]): InputSource {
  const counts = new Map<InputSource, number>();
  for (const s of sources) counts.set(s, (counts.get(s) ?? 0) + 1);
  let best: InputSource = "pointer";
  let bestCount = -1;
  for (const [s, c] of counts) {
    if (c > bestCount) {
      best = s;
      bestCount = c;
    }
  }
  return best;
}

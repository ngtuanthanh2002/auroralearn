"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { getPianoSampler } from "@/lib/audio/pianoSampler";
import { addNote, deleteNotes, gridStep, moveNotes, resizeNote, setNoteProps, type GridSpec } from "@/lib/editor/noteEdit";
import { isBlackKey, letterName, solfegeName } from "@/lib/music/notes";
import type { Finger, SongNote } from "@/lib/song/types";

interface PianoRollEditorProps {
  notes: readonly SongNote[];
  /** commit=false: xem trước khi đang kéo; commit=true: ghi vào lịch sử. */
  onChange: (notes: SongNote[], commit: boolean) => void;
  grid: GridSpec;
  durationSec: number;
  downbeats: readonly number[];
  height?: number;
}

const ROW_H = 14;
const GUTTER = 64;
const EDGE_PX = 6;

type Drag =
  | { kind: "move"; startX: number; startY: number; origin: SongNote[]; ids: Set<string> }
  | { kind: "resize"; id: string; origin: SongNote[] };

export function PianoRollEditor({ notes, onChange, grid, durationSec, downbeats, height = 460 }: PianoRollEditorProps) {
  const [pxPerSec, setPxPerSec] = useState(140);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const dragRef = useRef<Drag | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const { low, high } = useMemo(() => {
    const midis = notes.map((n) => n.midi);
    const lo = midis.length ? Math.min(...midis) : 55;
    const hi = midis.length ? Math.max(...midis) : 72;
    return { low: Math.max(21, lo - 5), high: Math.min(108, hi + 5) };
  }, [notes]);

  const rows = high - low + 1;
  const width = Math.max(600, (durationSec + 2) * pxPerSec);
  const svgHeight = rows * ROW_H;
  const yOf = (midi: number) => (high - midi) * ROW_H;
  const step = gridStep(grid);

  // Phím tắt
  const live = useRef({ notes, selection, onChange, grid });
  useEffect(() => {
    live.current = { notes, selection, onChange, grid };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const { notes: ns, selection: sel, onChange: change, grid: g } = live.current;
      if (sel.size === 0) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        change(deleteNotes(ns, sel), true);
        setSelection(new Set());
        e.preventDefault();
      } else if (/^[1-5]$/.test(e.key)) {
        change(setNoteProps(ns, sel, { finger: Number(e.key) as Finger }), true);
      } else if (e.key === "l" || e.key === "L") {
        change(setNoteProps(ns, sel, { hand: "left" }), true);
      } else if (e.key === "r" || e.key === "R") {
        change(setNoteProps(ns, sel, { hand: "right" }), true);
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        change(moveNotes(ns, sel, 0, e.key === "ArrowUp" ? 1 : -1, g), true);
        e.preventDefault();
      } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.ctrlKey) {
        change(moveNotes(ns, sel, (e.key === "ArrowRight" ? 1 : -1) * gridStep(g), 0, g), true);
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toLocal = (e: ReactPointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onNoteDown = (e: ReactPointerEvent<SVGRectElement>, note: SongNote) => {
    e.stopPropagation();
    (e.currentTarget.ownerSVGElement ?? e.currentTarget).setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const nearRightEdge = rect.right - e.clientX <= EDGE_PX;
    let sel = selection;
    if (e.shiftKey) {
      sel = new Set(selection);
      if (sel.has(note.id)) sel.delete(note.id);
      else sel.add(note.id);
    } else if (!selection.has(note.id)) {
      sel = new Set([note.id]);
    }
    setSelection(sel);
    void getPianoSampler()
      .init()
      .then(() => getPianoSampler().play(note.midi, 0.3));
    dragRef.current = nearRightEdge
      ? { kind: "resize", id: note.id, origin: [...notes] }
      : { kind: "move", startX: e.clientX, startY: e.clientY, origin: [...notes], ids: sel };
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === "move") {
      const dt = (e.clientX - d.startX) / pxPerSec;
      const dMidi = -Math.round((e.clientY - d.startY) / ROW_H);
      onChange(moveNotes(d.origin, d.ids, dt, dMidi, grid), false);
    } else {
      const { x } = toLocal(e);
      onChange(resizeNote(d.origin, d.id, x / pxPerSec, grid), false);
    }
  };

  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d) onChange([...live.current.notes], true);
  };

  const onBackgroundDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.target !== e.currentTarget && !(e.target as Element).classList.contains("roll-bg")) return;
    setSelection(new Set());
  };

  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const midi = high - Math.floor(y / ROW_H);
    const res = addNote(notes, { midi, start: x / pxPerSec, duration: 60 / grid.bpm }, grid);
    onChange(res.notes, true);
    setSelection(new Set([res.id]));
    void getPianoSampler()
      .init()
      .then(() => getPianoSampler().play(midi, 0.3));
  };

  const gridLines = useMemo(() => {
    const lines: { x: number; strong: 0 | 1 | 2 }[] = [];
    const beat = 60 / grid.bpm;
    const downSet = new Set(downbeats.map((t) => Math.round(t * 1000)));
    for (let t = 0; t <= durationSec + 2; t += step) {
      const isBeat = Math.abs(t / beat - Math.round(t / beat)) < 1e-6;
      const isDown = downSet.has(Math.round(t * 1000));
      lines.push({ x: t * pxPerSec, strong: isDown ? 2 : isBeat ? 1 : 0 });
    }
    return lines;
  }, [grid.bpm, step, durationSec, pxPerSec, downbeats]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
        <label className="flex items-center gap-2">
          Thu phóng
          <input type="range" min={40} max={400} value={pxPerSec} onChange={(e) => setPxPerSec(Number(e.target.value))} className="accent-brand" />
        </label>
        <span>
          Nhấp đúp: thêm nốt · Kéo: dời · Kéo mép phải: đổi độ dài · Shift+nhấp: chọn nhiều · Delete: xóa · 1-5: ngón · L/R: tay · phím mũi tên: dịch
        </span>
        <span className="ml-auto text-ink">{selection.size} nốt đang chọn</span>
      </div>
      <div className="relative overflow-auto rounded-xl border border-line bg-surface-2" style={{ height }}>
        <div className="flex" style={{ width: width + GUTTER }}>
          <div className="sticky left-0 z-10 shrink-0 bg-surface-2" style={{ width: GUTTER, height: svgHeight }}>
            {Array.from({ length: rows }, (_, i) => {
              const midi = high - i;
              return (
                <div
                  key={midi}
                  className={`flex items-center justify-end border-b border-line pr-1.5 text-[9px] ${isBlackKey(midi) ? "bg-stage-2 text-on-stage-muted" : "bg-surface-2 text-ink-muted"}`}
                  style={{ height: ROW_H }}
                >
                  {midi % 12 === 0 ? `${solfegeName(midi)} ${letterName(midi)}` : ""}
                </div>
              );
            })}
          </div>
          <svg
            ref={svgRef}
            width={width}
            height={svgHeight}
            onPointerDown={onBackgroundDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={onDoubleClick}
            className="select-none"
          >
            {Array.from({ length: rows }, (_, i) => (
              <rect key={i} className="roll-bg" x={0} y={i * ROW_H} width={width} height={ROW_H} fill={isBlackKey(high - i) ? "#0b1236" : "#151e4d"} />
            ))}
            {gridLines.map((l, i) => (
              <line
                key={i}
                x1={l.x}
                x2={l.x}
                y1={0}
                y2={svgHeight}
                stroke={l.strong === 2 ? "rgba(14,24,111,0.45)" : l.strong === 1 ? "rgba(14,24,111,0.16)" : "rgba(14,24,111,0.07)"}
                pointerEvents="none"
              />
            ))}
            {notes.map((n) => {
              const selected = selection.has(n.id);
              // Cùng token --hand-left / --hand-right trong globals.css
              const fill = n.hand === "left" ? "#d97706" : "#2f4bd8";
              const w = Math.max(4, n.duration * pxPerSec);
              return (
                <g key={n.id}>
                  <rect
                    x={n.start * pxPerSec}
                    y={yOf(n.midi) + 1}
                    width={w}
                    height={ROW_H - 2}
                    rx={3}
                    fill={fill}
                    fillOpacity={0.35 + n.velocity * 0.6}
                    stroke={selected ? "#17e0bc" : "rgba(11,18,54,0.6)"}
                    strokeWidth={selected ? 2 : 1}
                    style={{ cursor: "grab" }}
                    onPointerDown={(e) => onNoteDown(e, n)}
                  />
                  {n.finger && w > 12 && (
                    <text x={n.start * pxPerSec + 4} y={yOf(n.midi) + ROW_H - 4} fontSize={9} fontWeight={700} fill="#0b1236" pointerEvents="none">
                      {n.finger}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}

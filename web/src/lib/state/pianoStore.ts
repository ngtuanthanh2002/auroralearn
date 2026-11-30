import { create } from "zustand";
import type { NoteLabelStyle } from "@/lib/music/notes";
import type { InputSource } from "@/lib/input/types";
import type { Finger, Hand } from "@/lib/song/types";

export type KeyStatus = "neutral" | "hit" | "wrong";

export interface ActiveKey {
  /** Tăng dần mỗi lần nhấn - dùng làm key để chạy lại hiệu ứng. */
  pressId: number;
  source: InputSource;
  velocity: number;
  hand?: Hand;
  finger?: Finger;
  status: KeyStatus;
}

export interface GuideKey {
  /** Có thể null khi dữ liệu bài đến từ server. */
  hand?: Hand | null;
  finger?: Finger | null;
}

export interface HoverKey {
  hand: Hand;
  finger: Finger;
}

interface PianoState {
  active: Record<number, ActiveKey>;
  guide: Record<number, GuideKey>;
  hover: Record<number, HoverKey>;
  labelStyle: NoteLabelStyle;
  lastPress: { midi: number; pressId: number } | null;
  press: (midi: number, info: Omit<ActiveKey, "pressId" | "status"> & { status?: KeyStatus }) => void;
  release: (midi: number) => void;
  setStatus: (midi: number, status: KeyStatus) => void;
  /** Gắn tay/ngón (từ camera) cho phím đang nhấn. */
  annotate: (midi: number, info: { hand?: Hand; finger?: Finger }) => void;
  setGuide: (guide: Record<number, GuideKey>) => void;
  setHover: (hover: Record<number, HoverKey>) => void;
  setLabelStyle: (style: NoteLabelStyle) => void;
  clearAll: () => void;
}

let pressCounter = 0;

export const usePianoStore = create<PianoState>()((set) => ({
  active: {},
  guide: {},
  hover: {},
  labelStyle: "both",
  lastPress: null,
  press: (midi, info) =>
    set((s) => {
      const pressId = ++pressCounter;
      return {
        active: { ...s.active, [midi]: { ...info, status: info.status ?? "neutral", pressId } },
        lastPress: { midi, pressId },
      };
    }),
  release: (midi) =>
    set((s) => {
      if (!(midi in s.active)) return s;
      const next = { ...s.active };
      delete next[midi];
      return { active: next };
    }),
  setStatus: (midi, status) =>
    set((s) => {
      const cur = s.active[midi];
      if (!cur) return s;
      return { active: { ...s.active, [midi]: { ...cur, status } } };
    }),
  annotate: (midi, info) =>
    set((s) => {
      const cur = s.active[midi];
      if (!cur) return s;
      return { active: { ...s.active, [midi]: { ...cur, ...info } } };
    }),
  setGuide: (guide) => set({ guide }),
  setHover: (hover) => set({ hover }),
  setLabelStyle: (labelStyle) => set({ labelStyle }),
  clearAll: () => set({ active: {}, guide: {}, hover: {}, lastPress: null }),
}));

export function colorForKey(key: { status: KeyStatus; hand?: Hand }): string {
  if (key.status === "hit") return "var(--hit)";
  if (key.status === "wrong") return "var(--wrong)";
  if (key.hand === "left") return "var(--hand-left)";
  if (key.hand === "right") return "var(--hand-right)";
  return "var(--neutral-press)";
}

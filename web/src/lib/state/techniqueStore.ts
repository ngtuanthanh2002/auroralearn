import { create } from "zustand";
import type { TechniqueSegment } from "@/lib/input/technique";

/** Nốt gần nhất micro nghe được kèm kỹ thuật nhận ra (rung / nhấn) - chỉ để hiển thị nhận xét tham khảo. */
export const useTechniqueStore = create<{ last: TechniqueSegment | null; set: (s: TechniqueSegment | null) => void }>()((set) => ({
  last: null,
  set: (last) => set({ last }),
}));

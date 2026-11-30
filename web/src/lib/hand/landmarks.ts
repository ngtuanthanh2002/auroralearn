import type { Finger } from "@/lib/song/types";

/** Chỉ số 21 landmark bàn tay của MediaPipe Hand Landmarker. */
export const LM = {
  WRIST: 0,
  THUMB_CMC: 1,
  THUMB_MCP: 2,
  THUMB_IP: 3,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_DIP: 15,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_DIP: 19,
  PINKY_TIP: 20,
} as const;

/** Ngón theo quy ước piano: 1 = cái, 2 = trỏ, 3 = giữa, 4 = áp út, 5 = út. */
export const FINGER_JOINTS: Record<Finger, { base: number; mid: number; tip: number }> = {
  1: { base: LM.THUMB_MCP, mid: LM.THUMB_IP, tip: LM.THUMB_TIP },
  2: { base: LM.INDEX_MCP, mid: LM.INDEX_PIP, tip: LM.INDEX_TIP },
  3: { base: LM.MIDDLE_MCP, mid: LM.MIDDLE_PIP, tip: LM.MIDDLE_TIP },
  4: { base: LM.RING_MCP, mid: LM.RING_PIP, tip: LM.RING_TIP },
  5: { base: LM.PINKY_MCP, mid: LM.PINKY_PIP, tip: LM.PINKY_TIP },
};

export const FINGERS: Finger[] = [1, 2, 3, 4, 5];

export const FINGER_NAME_VI: Record<Finger, string> = {
  1: "ngón cái",
  2: "ngón trỏ",
  3: "ngón giữa",
  4: "ngón áp út",
  5: "ngón út",
};

export interface Landmark3 {
  x: number;
  y: number;
  z: number;
}

/** Góc (độ) tại khớp b giữa hai đoạn b→a và b→c. 180 = thẳng. */
export function jointAngleDeg(a: Landmark3, b: Landmark3, c: Landmark3): number {
  const v1 = { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
  const v2 = { x: c.x - b.x, y: c.y - b.y, z: c.z - b.z };
  const dot = v1.x * v2.x + v1.y * v2.y + v1.z * v2.z;
  const n1 = Math.hypot(v1.x, v1.y, v1.z);
  const n2 = Math.hypot(v2.x, v2.y, v2.z);
  if (n1 === 0 || n2 === 0) return 180;
  return (Math.acos(Math.min(1, Math.max(-1, dot / (n1 * n2)))) * 180) / Math.PI;
}

const KEY = "pianoai.latencyOffset";

/** Độ trễ input đã đo (giây); 0 nếu chưa đo. */
export function loadLatencyOffset(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

export function saveLatencyOffset(seconds: number): void {
  try {
    localStorage.setItem(KEY, String(seconds));
  } catch {
    /* localStorage bị chặn */
  }
}

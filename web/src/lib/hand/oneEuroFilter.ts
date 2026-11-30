/**
 * One Euro Filter - Casiez, Roussel, Vogel (CHI 2012), "1€ Filter: A Simple Speed-based Low-pass Filter
 * for Noisy Input in Interactive Systems".
 * Giảm rung khi tay đứng yên (cutoff thấp), giảm trễ khi tay di chuyển nhanh (cutoff tăng theo tốc độ).
 */

export interface OneEuroParams {
  /** Hz. Nhỏ hơn → mượt hơn nhưng trễ hơn khi chậm. */
  minCutoff: number;
  /** Hệ số tăng cutoff theo tốc độ. Lớn hơn → ít trễ khi nhanh. */
  beta: number;
  /** Hz, cutoff cho đạo hàm. */
  dCutoff: number;
}

/**
 * Lọc cho hiển thị (khung xương, phím dưới đầu ngón).
 * Đo 2026-09-14 trên video piano thật (Wikimedia, Diabelli op.149, CC BY 3.0): bộ cũ (1.0, beta 0) là lọc thấp
 * cố định 1 Hz, làm mất gần hết chuyển động nhấn (0 lần nhấn trong 27 s) → thêm beta để giảm trễ khi tay di chuyển.
 */
export const DEFAULT_ONE_EURO: OneEuroParams = { minCutoff: 1.0, beta: 5.0, dCutoff: 1.0 };

/** Lọc riêng cho phát hiện nhấn: ít trễ để giữ vận tốc cú nhấn (chọn theo cùng bản ghi trên). */
export const PRESS_ONE_EURO: OneEuroParams = { minCutoff: 3.0, beta: 10.0, dCutoff: 1.0 };

function smoothingFactor(cutoff: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export class OneEuroFilter {
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev = 0;

  constructor(private params: OneEuroParams = DEFAULT_ONE_EURO) {}

  setParams(params: OneEuroParams): void {
    this.params = params;
  }

  reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
  }

  /** @param t thời gian tính bằng giây (tăng dần). */
  filter(x: number, t: number): number {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.tPrev = t;
      return x;
    }
    const dt = t - this.tPrev;
    if (dt <= 0) return this.xPrev;
    const dx = (x - this.xPrev) / dt;
    const aD = smoothingFactor(this.params.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.params.minCutoff + this.params.beta * Math.abs(dxHat);
    const a = smoothingFactor(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = t;
    return xHat;
  }
}

/** Lọc cả bàn tay: 21 landmark × (x, y, z). */
export class LandmarkSetFilter {
  private filters: OneEuroFilter[];

  constructor(
    private readonly landmarkCount = 21,
    params: OneEuroParams = DEFAULT_ONE_EURO,
  ) {
    this.filters = Array.from({ length: landmarkCount * 3 }, () => new OneEuroFilter(params));
  }

  setParams(params: OneEuroParams): void {
    for (const f of this.filters) f.setParams(params);
  }

  reset(): void {
    for (const f of this.filters) f.reset();
  }

  filter(points: ReadonlyArray<{ x: number; y: number; z: number }>, t: number): Array<{ x: number; y: number; z: number }> {
    if (points.length !== this.landmarkCount) {
      throw new Error(`Expected ${this.landmarkCount} landmarks, got ${points.length}`);
    }
    return points.map((p, i) => ({
      x: this.filters[i * 3].filter(p.x, t),
      y: this.filters[i * 3 + 1].filter(p.y, t),
      z: this.filters[i * 3 + 2].filter(p.z, t),
    }));
  }
}

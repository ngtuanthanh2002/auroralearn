/**
 * Homography phẳng 3×3 từ 4 cặp điểm (DLT, h33 = 1), dùng để ánh xạ toạ độ ảnh camera
 * sang mặt phẳng bàn phím sau khi người dùng chọn 4 góc.
 */

export interface Point2 {
  x: number;
  y: number;
}

/** Ma trận hàng [h11, h12, h13, h21, h22, h23, h31, h32, h33]. */
export type Homography = readonly number[];

export function computeHomography(src: readonly Point2[], dst: readonly Point2[]): Homography {
  if (src.length !== 4 || dst.length !== 4) throw new Error("computeHomography cần đúng 4 cặp điểm");
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinear(A, b);
  return [...h, 1];
}

export function applyHomography(H: Homography, p: Point2): Point2 {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  if (Math.abs(w) < 1e-12) return { x: NaN, y: NaN };
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / w,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / w,
  };
}

export function invertHomography(H: Homography): Homography {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) throw new Error("Homography suy biến, không nghịch đảo được");
  const inv = [
    A,
    -(b * i - c * h),
    b * f - c * e,
    B,
    a * i - c * g,
    -(a * f - c * d),
    C,
    -(a * h - b * g),
    a * e - b * d,
  ].map((v) => v / det);
  return inv.map((v) => v / inv[8]);
}

/** Khử Gauss có chọn phần tử trụ. Ném lỗi nếu hệ suy biến (ví dụ 3 điểm thẳng hàng). */
function solveLinear(Ain: number[][], bin: number[]): number[] {
  const n = bin.length;
  const A = Ain.map((row, i) => [...row, bin[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    }
    if (Math.abs(A[pivot][col]) < 1e-12) throw new Error("Hệ phương trình suy biến: 4 điểm không hợp lệ (có 3 điểm thẳng hàng?)");
    [A[col], A[pivot]] = [A[pivot], A[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = A[r][col] / A[col][col];
      if (factor === 0) continue;
      for (let k = col; k <= n; k++) A[r][k] -= factor * A[col][k];
    }
  }
  return A.map((row, i) => row[n] / row[i]);
}

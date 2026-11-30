import type { Point2 } from "./homography";

/**
 * Khung vàng của chế độ "Trên không" kéo được (khách 2026-11-22: "set up bàn phím đàn vừa tầm mắt hơn, kiểu để được
 * cùi chỏ lên mặt bàn rồi giơ tay lên chơi cho đỡ mỏi, chứ giơ tay cao lên là bị mỏi").
 *
 * Khung là hình chữ nhật thẳng (4 góc: trong-trái, trong-phải, ngoài-phải, ngoài-trái) theo toạ độ HIỂN THỊ 0..1.
 * - Kéo ở sát VẠCH NHẤN (cạnh trên) thì chỉ dời vạch lên xuống (đổi chiều cao khung).
 * - Kéo ở trong khung thì dời cả khung (ngang và dọc).
 * Mọi giá trị kẹp trong khung hình với lề `EDGE`; chiều cao khung không nhỏ hơn `MIN_HEIGHT` để còn chỗ hạ ngón.
 *
 * Mặc định `DEFAULT_AIR_FRAME`: vạch ở 60% chiều cao khung hình, đáy ở 95%, ngang gần hết khung hình. Trước
 * 2026-11-22 là 50%..85% và 8%..92%: vạch giữa khung hình nên phải giơ tay ngang ngực. Giá trị mới là khởi điểm,
 * chưa có ảnh tư thế từ camera của khách để chọn; người dùng tự kéo và máy nhớ.
 */
export const EDGE = 0.02;
export const MIN_HEIGHT = 0.12;
/** Bán kính (theo chiều cao khung hình) quanh vạch nhấn mà con trỏ được coi là "cầm vào vạch". */
export const LINE_GRAB = 0.06;

export const DEFAULT_AIR_FRAME: Point2[] = [
  { x: 0.04, y: 0.6 },
  { x: 0.96, y: 0.6 },
  { x: 0.96, y: 0.95 },
  { x: 0.04, y: 0.95 },
];

export type FrameGrab = "line" | "move" | null;

export interface FrameRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function frameRect(corners: readonly Point2[]): FrameRect {
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

export function rectToCorners(r: FrameRect): Point2[] {
  return [
    { x: r.left, y: r.top },
    { x: r.right, y: r.top },
    { x: r.right, y: r.bottom },
    { x: r.left, y: r.bottom },
  ];
}

/** Con trỏ ở (x, y) đang cầm vào đâu của khung. Ưu tiên vạch: trong dải quanh vạch và trong bề ngang khung. */
export function hitFrame(corners: readonly Point2[], p: Point2): FrameGrab {
  const r = frameRect(corners);
  const inX = p.x >= r.left - 0.02 && p.x <= r.right + 0.02;
  if (inX && Math.abs(p.y - r.top) <= LINE_GRAB) return "line";
  if (inX && p.y > r.top && p.y <= r.bottom) return "move";
  return null;
}

/** Dời vạch nhấn tới `y`, giữ đáy khung. */
export function moveLine(corners: readonly Point2[], y: number): Point2[] {
  const r = frameRect(corners);
  const top = Math.min(Math.max(EDGE, y), r.bottom - MIN_HEIGHT);
  return rectToCorners({ ...r, top });
}

/** Dời cả khung đi (dx, dy), kẹp trong khung hình. */
export function moveFrame(corners: readonly Point2[], dx: number, dy: number): Point2[] {
  const r = frameRect(corners);
  const w = r.right - r.left;
  const h = r.bottom - r.top;
  const left = Math.min(Math.max(EDGE, r.left + dx), 1 - EDGE - w);
  const top = Math.min(Math.max(EDGE, r.top + dy), 1 - EDGE - h);
  return rectToCorners({ left, right: left + w, top, bottom: top + h });
}

/** Bốn góc có hợp lệ để kéo không (chữ nhật thẳng, trong khung hình). Khung do hiệu chỉnh 4 góc tự do thì không. */
export function isAxisAligned(corners: readonly Point2[], tol = 1e-6): boolean {
  if (corners.length !== 4) return false;
  const [a, b, c, d] = corners;
  return Math.abs(a.y - b.y) < tol && Math.abs(c.y - d.y) < tol && Math.abs(a.x - d.x) < tol && Math.abs(b.x - c.x) < tol;
}

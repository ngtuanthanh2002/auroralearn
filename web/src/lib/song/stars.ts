/**
 * Số sao cho một bài trong thư viện (khách yêu cầu 2026-10-22: "có dấu 5 sao kiểu để thể hiện mình đã chơi chưa, và chơi
 * được bao nhiêu sao"). Tính từ ĐIỂM CAO NHẤT (`overall` 0-100 của buổi tập, máy chủ trả `myBest`).
 *
 * Ngưỡng là quyết định sản phẩm (không phải số đo): 1 sao = đã chơi xong ít nhất một lượt, rồi mỗi mốc điểm thêm một sao.
 * Điểm `overall` ở chế độ Chấm điểm gồm cả nhịp; chế độ Chờ nốt là tỉ lệ bấm đúng ngay lần đầu.
 */
export const STAR_THRESHOLDS = [0, 60, 75, 85, 95] as const;

export interface SongBest {
  overall: number;
  sessions: number;
}

/** 0 = chưa chơi; 1..5 sao. */
export function starsFor(best: SongBest | null | undefined): number {
  if (!best || best.sessions <= 0) return 0;
  let stars = 0;
  for (const t of STAR_THRESHOLDS) if (best.overall >= t) stars++;
  return stars;
}

/** Điểm tối thiểu để lên sao kế tiếp, null nếu đã 5 sao. */
export function nextStarAt(stars: number): number | null {
  return stars >= 5 ? null : STAR_THRESHOLDS[stars];
}

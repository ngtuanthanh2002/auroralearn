import { buildLaneLayout, type KeyboardLayout } from "@/lib/music/notes";

/**
 * Bố cục phím trong khung vàng của chế độ "Trên không" (khách báo 2026-09-29: "dễ nhầm phím đen", "bấm liên tục Đô Mi Sol
 * La nhảy không mượt", "khó với người chưa biết chơi").
 *
 * Trên không, phím được chọn CHỈ theo vị trí ngang (`zonePress.keyUnderX`), không có độ sâu như đàn thật, nên phím đen
 * (rộng 0,58 phím trắng) chiếm 5 x 0,58 / 7 = 41% bề ngang mỗi quãng tám. Phần còn lại cho phím trắng: Đô 0,63, Rê 0,58,
 * Mi 0,63, Sol 0,52, La 0,52 bề ngang của nó (tính từ `BLACK_KEY_WIDTH`, `BLACK_KEY_SHIFT` trong lib/music/notes.ts).
 * - "song": mỗi cao độ có trong bài (đoạn đang học) là một làn rộng bằng nhau, không còn phím nào không dùng tới.
 * - "white": chỉ phím trắng, mỗi phím trọn bề ngang của nó (không nhấn được nốt thăng/giáng). Có nốt bài thì chỉ lấy
 *   các quãng tám chứa nốt bài (từ Đô dưới nốt thấp nhất tới Đô trên nốt cao nhất, ít nhất một quãng tám) để phím vừa
 *   đầu ngón: khách 2026-11-22 xem 3 làn to của chế độ "song" thì nói "để hết cả bàn phím lên như bình thường, 3 nốt
 *   cần bấm thì in đậm, phím nhỏ vừa ngón tay". MẶC ĐỊNH từ 2026-11-22 (trước là "song" khi có bài).
 * - "full": bàn phím đầy đủ như trước.
 */
export type AirKeySet = "song" | "white" | "full";

export function hasBlackKeys(layout: KeyboardLayout): boolean {
  return layout.keys.some((k) => k.black);
}

/**
 * Dải phím trắng cho chế độ "white" khi có nốt bài: [Đô dưới hoặc bằng nốt thấp nhất, Đô trên hoặc bằng nốt cao nhất],
 * ít nhất một quãng tám, cắt theo dải của bàn phím gốc.
 */
export function airWhiteRange(base: KeyboardLayout, songMidis: readonly number[]): { low: number; high: number } {
  const lo = Math.floor(Math.min(...songMidis) / 12) * 12;
  const maxMidi = Math.max(...songMidis);
  let hi = maxMidi % 12 === 0 ? maxMidi : Math.ceil(maxMidi / 12) * 12;
  if (hi - lo < 12) hi = lo + 12;
  return { low: Math.max(base.lowMidi, lo), high: Math.min(base.highMidi, hi) };
}

export function buildAirLayout(base: KeyboardLayout, set: AirKeySet, songMidis?: readonly number[]): KeyboardLayout {
  // Bố cục làn (đàn tranh, đàn nguyệt) đã không có phím đen.
  if (set === "full" || !hasBlackKeys(base)) return base;
  if (set === "song" && songMidis && songMidis.length > 0) return buildLaneLayout(songMidis);
  let whites = base.keys.filter((k) => !k.black).map((k) => k.midi);
  if (songMidis && songMidis.length > 0) {
    const { low, high } = airWhiteRange(base, songMidis);
    const inRange = whites.filter((m) => m >= low && m <= high);
    if (inRange.length > 0) whites = inRange;
  }
  return buildLaneLayout(whites);
}

/**
 * Bề ngang NHỎ NHẤT mà một nốt thật sự chiếm được trong khung vàng, tính theo phần của cả khung (0..1). Trên không chỉ
 * xét vị trí ngang, nên phần phím trắng bị phím đen che coi như mất.
 */
export function narrowestTarget(layout: KeyboardLayout): number {
  let min = Infinity;
  for (const k of layout.keys) {
    let width = k.width;
    if (!k.black) {
      for (const b of layout.keys) {
        if (!b.black) continue;
        const overlap = Math.min(k.x + k.width, b.x + b.width) - Math.max(k.x, b.x);
        if (overlap > 0) width -= overlap;
      }
    }
    min = Math.min(min, width);
  }
  return min / layout.whiteKeyCount;
}

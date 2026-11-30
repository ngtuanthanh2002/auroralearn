/**
 * Số phách của LƯỚI BEAT (`song.beats`) trong một ô nhịp.
 *
 * Nhịp ghép (tử số chia hết cho 3 và lớn hơn 3: 6/8, 9/8, 12/8, 6/4) tính mỗi phách là một nốt chấm dôi, nên 6/8 có
 * 2 phách. Đây là quy ước của pretty_midi và music21 (nơi máy chủ lấy beat khi nhập MIDI/MusicXML), của
 * `analyzer/.../quantize.py::grid_beats_per_bar` và của `sheetTime.ts`. Trước 2026-09-21 trang Học bài dùng thẳng tử số:
 * bài 6/8 đếm vào 6 phách (3 ô nhịp) và máy đếm nhịp nhấn phách mạnh sai chỗ.
 */
export function isCompoundMeter(timeSignature: readonly [number, number] | readonly number[]): boolean {
  const num = timeSignature[0];
  return num % 3 === 0 && num > 3;
}

export function gridBeatsPerBar(timeSignature: readonly [number, number] | readonly number[]): number {
  const num = timeSignature[0];
  return isCompoundMeter(timeSignature) ? num / 3 : Math.max(1, num);
}

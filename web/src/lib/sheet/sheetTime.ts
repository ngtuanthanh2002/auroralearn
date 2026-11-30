import { isCompoundMeter } from "@/lib/song/meter";
import type { Song } from "@/lib/song/types";

/**
 * Giây trong bài -> vị trí trên bản nhạc tính bằng nốt đen (quarter). CÙNG công thức với máy chủ
 * (`server/app/services/exporter.py::_seconds_to_quarters`), để con trỏ trên sheet (OpenSheetMusicDisplay) khớp đúng vị trí
 * nốt mà máy chủ đã xếp vào ô nhịp: nội suy theo lưới phách `song.beats`, nhịp ghép (6/8, 9/8, 12/8) mỗi phách = 3 móc đơn.
 */
export function secondsToQuarters(song: Pick<Song, "beats" | "meta">): (t: number) => number {
  const [num, den] = song.meta.timeSignature;
  const compound = isCompoundMeter([num, den]);
  const qlPerBeat = (4 / den) * (compound ? 3 : 1);
  const beats = [...song.beats].sort((a, b) => a - b);
  if (beats.length < 2) {
    const qps = song.meta.bpm / 60;
    return (t) => t * qps;
  }
  const position = (t: number) => {
    // bisect_right(beats, t) - 1
    let lo = 0;
    let hi = beats.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beats[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(0, Math.min(lo - 1, beats.length - 2));
    const span = beats[i + 1] - beats[i];
    return span <= 0 ? i : i + (t - beats[i]) / span;
  };
  const origin = position(0);
  return (t) => (position(t) - origin) * qlPerBeat;
}

import type { SongPreview } from "@/components/library/SongThumb";
import type { Song } from "./types";

/**
 * Bản TypeScript của `services/songs.build_preview` (máy chủ), dùng cho bài mẫu dựng ở trình duyệt khi không có máy chủ.
 * Cùng quy ước: 8 ô nhịp đầu, tối đa 120 nốt, mỗi nốt [start, midi, duration, hand] với hand 0 = trái, 1 = phải.
 */
export const PREVIEW_MAX_NOTES = 120;
export const PREVIEW_BARS = 8;

export function previewFromSong(song: Song): SongPreview {
  const arrangement = song.arrangements?.piano?.normal;
  const notes = arrangement && arrangement.notes.length ? arrangement.notes : song.tracks.flatMap((t) => t.notes);
  let bar: number;
  if (song.downbeats && song.downbeats.length >= 2) bar = song.downbeats[1] - song.downbeats[0];
  else if (song.beats && song.beats.length >= 2) bar = (song.beats[1] - song.beats[0]) * (song.meta.timeSignature?.[0] ?? 4);
  else bar = (60 / Math.max(song.meta.bpm, 1)) * 4;
  const span = Math.max(Math.min(bar * PREVIEW_BARS, song.meta.durationSec || bar * PREVIEW_BARS), 1);
  const picked = notes
    .filter((n) => n.start < span)
    .sort((a, b) => a.start - b.start || a.midi - b.midi)
    .slice(0, PREVIEW_MAX_NOTES);
  return {
    span: Math.round(span * 1000) / 1000,
    notes: picked.map((n) => [Math.round(n.start * 1000) / 1000, n.midi, Math.round(n.duration * 1000) / 1000, n.hand === "left" ? 0 : 1]),
  };
}

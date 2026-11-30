/**
 * Định dạng bài hát nội bộ (schemaVersion 1) - NGUỒN CHÂN LÝ DUY NHẤT cho mọi màn hình.
 * Dùng chung với analyzer Python (analyzer/pianoai_analyzer/schema.py) - sửa ở đây phải sửa bên đó.
 * Mọi thời gian tính bằng GIÂY kể từ đầu bài.
 */

export type Hand = "left" | "right";
export type Finger = 1 | 2 | 3 | 4 | 5;
export type Difficulty = "easy" | "normal" | "hard";
export type SongSource = "midi" | "musicxml" | "audio" | "omr" | "demo";
export type TrackRole = "melody" | "accompaniment" | "bass" | "other";

export interface SongNote {
  /** Duy nhất trong bài. */
  id: string;
  /** 21..108 */
  midi: number;
  start: number;
  duration: number;
  /** 0..1 */
  velocity: number;
  /** Server (pydantic) có thể trả `null` thay vì bỏ trường. */
  hand?: Hand | null;
  finger?: Finger | null;
}

export interface SongTrack {
  id: string;
  name: string;
  role: TrackRole;
  notes: SongNote[];
}

export interface ChordEvent {
  start: number;
  end: number;
  /** Ký hiệu hợp âm, ví dụ "C", "Am", "G7". "N" = không có hợp âm. */
  label: string;
  /** Các nốt MIDI của thế bấm gợi ý cho piano. */
  midi: number[];
}

export interface GuitarChordShape {
  /** -1 = không gảy, 0 = dây buông. Thứ tự dây: 6 (E trầm) → 1 (E cao). */
  frets: number[];
  fingers: number[];
  baseFret: number;
  barres: number[];
  midi: number[];
}

export interface GuitarChordEvent {
  start: number;
  end: number;
  label: string;
  shape: GuitarChordShape | null;
  /**
   * Mẫu quạt cho MỘT Ô NHỊP; các ký tự chia đều độ dài ô nhịp, căn theo phách mạnh (downbeat), lặp mỗi ô.
   * "D" quạt xuống, "U" quạt lên, "-" nghỉ. Ví dụ 4/4 "D-DU-UDU" (mỗi ký tự = móc đơn).
   * Thống nhất với analyzer/pianoai_analyzer/theory/arrange.py (STRUM_PATTERNS).
   */
  strum: string;
}

export interface PianoArrangement {
  difficulty: Difficulty;
  notes: SongNote[];
}

export interface SongMeta {
  title: string;
  artist?: string;
  source: SongSource;
  durationSec: number;
  /** BPM đại diện (trung vị); tempo thực theo `beats`. */
  bpm: number;
  timeSignature: [number, number];
  key?: string;
}

export interface AnalysisInfo {
  /** Phiên bản pipeline / model đã dùng - để truy vết. */
  pipelineVersion: string;
  models: Record<string, string>;
  /** Cảnh báo cho người dùng (ví dụ: không tìm thấy giọng hát). */
  warnings: string[];
  /** true nếu người dùng/admin đã chỉnh sửa kết quả AI. */
  edited: boolean;
}

export interface Song {
  schemaVersion: 1;
  id: string;
  meta: SongMeta;
  /** Thời điểm các phách. */
  beats: number[];
  /** Thời điểm phách mạnh đầu ô nhịp (tập con của beats). */
  downbeats: number[];
  tracks: SongTrack[];
  chords: ChordEvent[];
  arrangements: {
    piano: Partial<Record<Difficulty, PianoArrangement>>;
    guitar: GuitarChordEvent[];
  };
  analysis?: AnalysisInfo;
}

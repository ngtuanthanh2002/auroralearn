/**
 * Nhạc cụ dây Việt Nam: đàn tranh (gảy dây buông) và đàn nguyệt (2 dây, bấm phím).
 *
 * NGUỒN THAM KHẢO (tra ngày 2026-09-16 và 2026-09-17, ghi lại để giáo viên đối chiếu):
 * - Số dây đàn tranh: Wikipedia tiếng Anh (en.wikipedia.org/wiki/Đàn_tranh): bản 16 dây xuất hiện thế kỷ 19 và là bản
 *   chuẩn "cho tới cuối thập niên 1970 - đầu 1980"; từ cuối thập niên 1980 "bản 17 dây trở thành bản chuẩn dùng khắp
 *   Việt Nam". Vì vậy mặc định của ứng dụng là 17 dây, vẫn chọn được 16 dây.
 * - Tên và cao độ dây: trang dạy đàn tranh dantranhpvv.wordpress.com (bài "Dây đàn Tranh") ghi năm bậc Hò Xự Xang Xê
 *   Cống, và nêu rõ hai cách gọi theo vùng: nhạc công miền Nam quy về Sol La Đô Rê Mi, miền Bắc quy về Đô Rê Fa Sol La.
 *   Trang này nhấn mạnh nhạc truyền thống KHÔNG cố định cao độ tuyệt đối, chỉ cần giữ đúng quan hệ quãng giữa các dây.
 *   Vì vậy ứng dụng cho chỉnh cao độ từng dây (lưu trên máy người dùng) thay vì ép một cao độ cố định.
 * - Đàn nguyệt: Wikipedia xác nhận đàn hai dây, phím tre, kỹ thuật nhấn dây. vietthuong.edu.vn ghi cần đàn khoảng 1 m,
 *   phím tre gắn theo thang 5 âm, và ba kiểu lên dây: dây Bắc quãng 5 đúng (nhạc vui, hùng tráng), dây Oán quãng 6 đúng
 *   (nhạc nghiêm trang, sâu lắng), dây Tố Lan quãng 7 thứ (nhạc dịu dàng). Một nguồn khác (quangmungmusic.vn) ghi dây
 *   Oán là quãng 4; ứng dụng để sẵn cả hai biến thể vì tài liệu không thống nhất.
 *
 * [CẦN VERIFY với giáo viên nhạc cụ dân tộc của khách]: khoảng cách phím đàn nguyệt trên cây đàn thật và cao độ tham
 * chiếu của từng dàn nhạc. Giao diện cho chọn cách lên dây và chỉnh từng dây nên giáo viên khớp được với đàn đang dùng.
 */

export type InstrumentId = "dan-tranh" | "dan-nguyet";

export interface Tuning {
  id: string;
  /** Tên hiển thị, ví dụ "Dây Bắc". */
  name: string;
  /** Giải thích ngắn cho người học. */
  note: string;
  /** Cao độ MIDI của từng dây buông, từ dây trầm nhất. */
  openMidi: number[];
}

export interface ZitherSpec {
  kind: "zither";
  id: InstrumentId;
  name: string;
  /** Số dây. Đàn tranh truyền thống 16 dây. */
  stringCount: number;
  tunings: Tuning[];
}

export interface FrettedSpec {
  kind: "fretted";
  id: InstrumentId;
  name: string;
  stringCount: number;
  tunings: Tuning[];
  /** Khoảng cách phím tính bằng nửa cung so với dây buông; phần tử 0 là dây buông (không bấm). */
  fretOffsets: number[];
}

export type InstrumentSpec = ZitherSpec | FrettedSpec;

/** Thang ngũ cung dạng Hò Xự Xang Xê Cống: 0, 2, 5, 7, 9 nửa cung so với Hò. */
export const PENTATONIC_STEPS = [0, 2, 5, 7, 9] as const;

/** Lặp một thang 5 âm theo quãng tám để có đủ `count` dây, bắt đầu từ `rootMidi`. */
export function buildPentatonicTuning(rootMidi: number, count: number, steps: readonly number[] = PENTATONIC_STEPS): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const octave = Math.floor(i / steps.length);
    out.push(rootMidi + 12 * octave + steps[i % steps.length]);
  }
  return out;
}

/**
 * Các điệu lên dây đàn tranh theo dotchuoinon.com (bài "Nhạc cụ cổ truyền VN - Đàn Tranh/Thập Lục", đọc 2026-09-19):
 * "Dây Bắc, Quảng: Sol - La - Do - Re - Mi - Sol", "Dây Nam Ai, Xuân: Sol - Si(giáng) - Do - Re - Fa - Sol",
 * "Dây Đảo: Sol - La - Do - Re - Fa - Sol". Tính bằng nửa cung so với Sol.
 */
export const DAN_TRANH_MODES = {
  bac: [0, 2, 5, 7, 9],
  namXuan: [0, 3, 5, 7, 10],
  dao: [0, 2, 5, 7, 10],
} as const;

/** Số dây đàn tranh chọn được: 17 là bản chuẩn hiện nay, 16 là bản cũ vẫn còn dùng. */
export const DAN_TRANH_STRING_COUNTS = [17, 16] as const;

export function danTranhTunings(stringCount: number): Tuning[] {
  return [
    {
      id: "sol",
      name: "Hò = Sol, điệu Bắc (Sol La Đô Rê Mi)",
      note: "Hò Xự Xang Xê Cống quy thành Sol La Đô Rê Mi (cũng là dây Bắc, Quảng), bắt đầu từ Sol 3 rồi lặp theo quãng tám.",
      openMidi: buildPentatonicTuning(55, stringCount), // Sol 3
    },
    {
      id: "nam-xuan",
      name: "Điệu Nam Ai, Xuân (Sol Si giáng Đô Rê Fa)",
      note: "Dây Nam Ai, Xuân: Sol - Si giáng - Đô - Rê - Fa, bắt đầu từ Sol 3 (nguồn: dotchuoinon.com).",
      openMidi: buildPentatonicTuning(55, stringCount, DAN_TRANH_MODES.namXuan),
    },
    {
      id: "dao",
      name: "Điệu Đảo (Sol La Đô Rê Fa)",
      note: "Dây Đảo: Sol - La - Đô - Rê - Fa, bắt đầu từ Sol 3 (nguồn: dotchuoinon.com).",
      openMidi: buildPentatonicTuning(55, stringCount, DAN_TRANH_MODES.dao),
    },
    {
      id: "do",
      name: "Hò = Đô (cách quy miền Bắc)",
      note: "Hò Xự Xang Xê Cống quy thành Đô Rê Fa Sol La, bắt đầu từ Đô 3 (Wikipedia tiếng Việt: thang Do Re Fa Sol La, từ C3 tới A6).",
      openMidi: buildPentatonicTuning(48, stringCount), // Đô 3
    },
  ];
}

export const DAN_TRANH: ZitherSpec = {
  kind: "zither",
  id: "dan-tranh",
  name: "Đàn tranh",
  stringCount: DAN_TRANH_STRING_COUNTS[0],
  tunings: danTranhTunings(DAN_TRANH_STRING_COUNTS[0]),
};

export const DAN_NGUYET: FrettedSpec = {
  kind: "fretted",
  id: "dan-nguyet",
  name: "Đàn nguyệt",
  stringCount: 2,
  // Phím chia theo thang ngũ cung, tính từ dây buông; 11 vị trí phủ hơn hai quãng tám.
  fretOffsets: [0, 2, 5, 7, 9, 12, 14, 17, 19, 21, 24],
  tunings: [
    {
      id: "bac",
      name: "Dây Bắc (quãng 5)",
      note: "Dây trầm Fa 3, dây cao Đô 4. Dùng cho bài vui, khỏe.",
      openMidi: [53, 60],
    },
    {
      id: "oan",
      name: "Dây Oán (quãng 6)",
      note: "Dây trầm Mi 3, dây cao Đô 4. Dùng cho bài trang nghiêm, sâu lắng (vietthuong.edu.vn).",
      openMidi: [52, 60],
    },
    {
      id: "oan-q4",
      name: "Dây Oán (quãng 4, biến thể)",
      note: "Dây trầm Sol 3, dây cao Đô 4. Một số tài liệu ghi dây Oán là quãng 4 (quangmungmusic.vn).",
      openMidi: [55, 60],
    },
    {
      id: "to-lan",
      name: "Dây Tố Lan (quãng 7 thứ)",
      note: "Dây trầm Rê 3, dây cao Đô 4. Dùng cho bài nhẹ nhàng.",
      openMidi: [50, 60],
    },
  ],
};

export const INSTRUMENTS: Record<InstrumentId, InstrumentSpec> = {
  "dan-tranh": DAN_TRANH,
  "dan-nguyet": DAN_NGUYET,
};

export interface StringHit {
  /** Chỉ số dây, 0 là dây trầm nhất. */
  string: number;
  /** Chỉ số phím trong `fretOffsets` (0 = dây buông). Đàn tranh luôn là 0. */
  fret: number;
  /** Cao độ thật khi gảy vị trí này. */
  midi: number;
  /** Lệch bao nhiêu nửa cung so với nốt cần chơi (0 = đúng, khác 0 = phải nhấn nhá thêm). */
  detune: number;
}

/** Vị trí gảy đúng cao độ `midi`, hoặc vị trí gần nhất nếu cách lên dây không có nốt đó. */
export function findPosition(spec: InstrumentSpec, tuning: Tuning, midi: number): StringHit | null {
  const frets = spec.kind === "fretted" ? spec.fretOffsets : [0];
  let best: StringHit | null = null;
  for (let s = 0; s < tuning.openMidi.length; s++) {
    for (let f = 0; f < frets.length; f++) {
      const sounded = tuning.openMidi[s] + frets[f];
      const detune = sounded - midi;
      if (best === null || Math.abs(detune) < Math.abs(best.detune)) {
        best = { string: s, fret: f, midi: sounded, detune };
      }
      // Đúng cao độ: ưu tiên phím thấp nhất trên dây trầm nhất tìm được.
      if (detune === 0) return { string: s, fret: f, midi: sounded, detune };
    }
  }
  return best;
}

/** Các vị trí chơi đúng cao độ `midi` (đàn nguyệt thường có 2 cách bấm cùng một nốt). */
export function allPositions(spec: InstrumentSpec, tuning: Tuning, midi: number): StringHit[] {
  const frets = spec.kind === "fretted" ? spec.fretOffsets : [0];
  const out: StringHit[] = [];
  for (let s = 0; s < tuning.openMidi.length; s++) {
    for (let f = 0; f < frets.length; f++) {
      if (tuning.openMidi[s] + frets[f] === midi) out.push({ string: s, fret: f, midi, detune: 0 });
    }
  }
  return out;
}

/** Tầm âm của nhạc cụ với cách lên dây đang chọn. */
export function pitchRange(spec: InstrumentSpec, tuning: Tuning): { low: number; high: number } {
  const frets = spec.kind === "fretted" ? spec.fretOffsets : [0];
  const maxFret = frets[frets.length - 1];
  return { low: Math.min(...tuning.openMidi), high: Math.max(...tuning.openMidi) + maxFret };
}

/** Bài có bao nhiêu phần trăm nốt chơi được đúng cao độ trên nhạc cụ này (giúp cảnh báo trước khi tập). */
export function playableRatio(spec: InstrumentSpec, tuning: Tuning, midis: readonly number[]): number {
  if (midis.length === 0) return 1;
  let ok = 0;
  for (const m of midis) {
    const p = findPosition(spec, tuning, m);
    if (p && p.detune === 0) ok++;
  }
  return ok / midis.length;
}

/**
 * Nhấn nâng cao độ tối đa bao nhiêu nửa cung. Nguồn (đọc 2026-09-19):
 * - dotchuoinon.com (Đàn Tranh): ngón nhấn dùng để tạo "các âm cao hơn nửa cung, một cung, hoặc một cung rưỡi" mà hệ
 *   thống dây không có sẵn -> tối đa 1.5 cung = 3 nửa cung.
 * - lopnhacnuhong.com (thủ pháp tay trái đàn tranh): ngón vuốt "làm tăng sức căng, nâng dây lên nửa cung hoặc một cung";
 *   "nhấn lên: đàn một cung nhạc rồi tay trái nhấn dây lên cao"; "nhấn xuống: lấy tay trái nhấn dây xuống trước, đàn
 *   một cung nhạc rồi bỏ tay trái ra".
 * - quangmungmusic.vn (đàn nguyệt): nhấn là bấm mạnh ngón để nâng cao độ.
 */
export const MAX_BEND_SEMITONES = 3;

/**
 * Vị trí gảy để ra `midi` bằng kỹ thuật NHẤN: dây/phím THẤP hơn gần nhất rồi nhấn NÂNG lên `bend` nửa cung (hướng nâng
 * đã có nguồn, xem MAX_BEND_SEMITONES). Trả null nếu thấp hơn dây trầm nhất hoặc phải nâng quá 3 nửa cung.
 */
export function bendSource(spec: InstrumentSpec, tuning: Tuning, midi: number): (StringHit & { bend: number }) | null {
  const frets = spec.kind === "fretted" ? spec.fretOffsets : [0];
  let best: (StringHit & { bend: number }) | null = null;
  for (let s = 0; s < tuning.openMidi.length; s++) {
    for (let f = 0; f < frets.length; f++) {
      const sounded = tuning.openMidi[s] + frets[f];
      if (sounded > midi) continue;
      if (best === null || sounded > best.midi) best = { string: s, fret: f, midi: sounded, detune: sounded - midi, bend: midi - sounded };
    }
  }
  return best && best.bend <= MAX_BEND_SEMITONES ? best : null;
}

/**
 * Một làn dọc dưới vùng nốt rơi (và một cột trên camera):
 * - "string": cao độ có sẵn (dây buông của đàn tranh, dây/phím của đàn nguyệt);
 * - "bend": nốt của bài không có sẵn, phải nhấn từ `source`;
 * - "out": nốt của bài không chơi được (thấp hơn dây trầm nhất, hoặc phải nhấn quá 1.5 cung).
 */
export interface Lane {
  midi: number;
  kind: "string" | "bend" | "out";
  /** Vị trí gảy: "string" là vị trí đúng cao độ (ưu tiên dây trầm, phím thấp); "bend" là dây gốc để nhấn. */
  source: (StringHit & { bend: number }) | null;
}

/** Các làn theo cao độ tăng dần: mọi cao độ có sẵn trên đàn + các nốt của bài phải nhấn / ngoài tầm. */
export function buildLanes(spec: InstrumentSpec, tuning: Tuning, songMidis: readonly number[] = []): Lane[] {
  const frets = spec.kind === "fretted" ? spec.fretOffsets : [0];
  const lanes = new Map<number, Lane>();
  for (let s = 0; s < tuning.openMidi.length; s++) {
    for (let f = 0; f < frets.length; f++) {
      const midi = tuning.openMidi[s] + frets[f];
      if (!lanes.has(midi)) lanes.set(midi, { midi, kind: "string", source: { string: s, fret: f, midi, detune: 0, bend: 0 } });
    }
  }
  for (const m of songMidis) {
    if (lanes.has(m)) continue;
    const src = bendSource(spec, tuning, m);
    lanes.set(m, { midi: m, kind: src ? "bend" : "out", source: src });
  }
  return [...lanes.values()].sort((a, b) => a.midi - b.midi);
}

/** Cách lên dây chơi được nhiều nốt của bài nhất mà không phải nhấn (gợi ý cho người học). */
export function bestTuning(spec: InstrumentSpec, tunings: readonly Tuning[], midis: readonly number[]): { tuning: Tuning; ratio: number } | null {
  let best: { tuning: Tuning; ratio: number } | null = null;
  for (const t of tunings) {
    const ratio = playableRatio(spec, t, midis);
    if (!best || ratio > best.ratio) best = { tuning: t, ratio };
  }
  return best;
}

import { isBlackKey, octaveOf, pitchClass } from "@/lib/music/notes";

/**
 * Dựng MusicXML ngắn cho hình minh họa khuông nhạc của Học cơ bản (khách 2026-11-22: "chỗ giới thiệu nốt thì nên để
 * hình bảng sheet nốt nhạc để họ phân biệt"). Vẽ bằng OpenSheetMusicDisplay (đã dùng cho bản nhạc ở trang Học bài)
 * để khóa Sol, khóa Fa, dòng kẻ phụ, hình nốt đúng chuẩn chứ không tự vẽ tay.
 *
 * Quy ước: divisions = 2 cho mỗi nốt đen, nên móc đơn = 1, nốt đen = 2, nốt trắng = 4, nốt tròn = 8. Ô nhịp 4/4 = 8.
 * Nốt được xếp lần lượt vào ô nhịp; ô cuối có thể chưa đủ phách (OSMD vẫn vẽ). Nhãn (tên nốt tiếng Việt) đặt làm lời
 * ca dưới nốt. Phím đen ghi bằng dấu thăng.
 */
export type NoteType = "whole" | "half" | "quarter" | "eighth";

export interface StaffNote {
  midi: number;
  type?: NoteType;
  /** Chữ dưới nốt (ví dụ "Đô"). */
  label?: string;
}

export interface StaffFigureDef {
  clef: "treble" | "bass";
  notes: StaffNote[];
  /** Mặc định 4/4. */
  beats?: number;
}

const DIVISIONS = 2;
const DURATION: Record<NoteType, number> = { whole: 8, half: 4, quarter: 2, eighth: 1 };
const STEP_OF_PC = ["C", "C", "D", "D", "E", "F", "F", "G", "G", "A", "A", "B"];

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function pitchXml(midi: number): string {
  const pc = pitchClass(midi);
  const alter = isBlackKey(midi) ? "<alter>1</alter>" : "";
  return `<pitch><step>${STEP_OF_PC[pc]}</step>${alter}<octave>${octaveOf(midi)}</octave></pitch>`;
}

function noteXml(n: StaffNote): string {
  const type = n.type ?? "quarter";
  const acc = isBlackKey(n.midi) ? "<accidental>sharp</accidental>" : "";
  const lyric = n.label ? `<lyric><syllabic>single</syllabic><text>${escapeXml(n.label)}</text></lyric>` : "";
  return `<note>${pitchXml(n.midi)}<duration>${DURATION[type]}</duration><type>${type}</type>${acc}${lyric}</note>`;
}

/** Chia nốt vào các ô nhịp theo tổng trường độ. */
export function splitMeasures(notes: readonly StaffNote[], beats = 4): StaffNote[][] {
  const cap = beats * DIVISIONS;
  const out: StaffNote[][] = [];
  let cur: StaffNote[] = [];
  let used = 0;
  for (const n of notes) {
    const d = DURATION[n.type ?? "quarter"];
    if (used > 0 && used + d > cap) {
      out.push(cur);
      cur = [];
      used = 0;
    }
    cur.push(n);
    used += d;
  }
  if (cur.length) out.push(cur);
  return out.length ? out : [[]];
}

export function lessonMusicXml(def: StaffFigureDef): string {
  const beats = def.beats ?? 4;
  const clef = def.clef === "treble" ? "<clef><sign>G</sign><line>2</line></clef>" : "<clef><sign>F</sign><line>4</line></clef>";
  const measures = splitMeasures(def.notes, beats)
    .map((ms, i) => {
      const attrs =
        i === 0
          ? `<attributes><divisions>${DIVISIONS}</divisions><key><fifths>0</fifths></key><time><beats>${beats}</beats><beat-type>4</beat-type></time>${clef}</attributes>`
          : "";
      return `<measure number="${i + 1}">${attrs}${ms.map(noteXml).join("")}</measure>`;
    })
    .join("");
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>` +
    `<part id="P1">${measures}</part></score-partwise>`
  );
}

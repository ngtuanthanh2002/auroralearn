import type { Finger, Hand } from "@/lib/song/types";
import type { StaffNote } from "./musicxml";
import { DEFAULT_RHYTHM, type RhythmDef } from "./rhythm";

/**
 * Bài học cơ bản cho người mới (khách yêu cầu 19.09.26: "phần lý thuyết hướng dẫn chơi: nhấn từng nốt nào là Đô Rê Mi,
 * bấm thế nào là hợp âm G, ngón nào để ở đâu"; 22.10.26: "thay vì ghi 1 đoạn ra thì mình nên kiểu có từng bước";
 * 22.11.26: "nên có hình ảnh, chỗ giới thiệu nốt thì để hình bảng sheet nốt nhạc; chia cấp độ, học xong bài 1 cái đi
 * map lên bài 2"; user chốt 23.11.26: khóa cứng bài sau, thêm hai bài mới là nhịp và trường độ, bài hát đầu tiên).
 *
 * Mỗi bài là một dãy BƯỚC ngắn (tiêu đề + 1-2 câu + HÌNH minh họa: khuông nhạc, bàn tay hoặc bàn phím), rồi tới bài
 * tập được chấm ngay, và câu đố nghe nốt (tùy chọn). Nội dung nhạc lý kiểm tra được bằng unit test (basics.test.ts):
 * - 7 tên nốt trên phím trắng lặp lại theo quãng tám: Đô Rê Mi Fa Sol La Si (C D E F G A B); Đô nằm ngay bên trái nhóm
 *   2 phím đen; MIDI 60 = Đô giữa (C4).
 * - Đánh số ngón: 1 ngón cái, 2 trỏ, 3 giữa, 4 áp út, 5 út, hai tay đánh số như nhau.
 * - Hợp âm ba ở thế gốc = nốt gốc + quãng 3 + quãng 5; trên phím trắng là "bấm một, cách một". Trưởng: 4 + 3 nửa cung;
 *   thứ: 3 + 4 nửa cung. Ngón bấm thế gốc thông dụng: tay phải 1-3-5, tay trái 5-3-1.
 * - Trường độ: nốt tròn 4 phách, nốt trắng 2, nốt đen 1, móc đơn 1/2 (nhịp 4/4, phách = nốt đen).
 * - Ode to Joy (Beethoven, phạm vi công cộng) câu đầu: Mi Mi Fa Sol Sol Fa Mi Rê Đô Đô Rê Mi Mi Rê Rê, toàn phím trắng
 *   trong thế Đô tay phải.
 */

export interface LessonKey {
  midi: number;
  hand: Hand;
  finger: Finger;
}

export type Exercise =
  | { kind: "sequence"; prompt: string; steps: LessonKey[] }
  | { kind: "chord"; prompt: string; keys: LessonKey[] }
  | { kind: "rhythm"; prompt: string; def: RhythmDef };

export interface ChordDef {
  id: string;
  /** Tên hiển thị: "Đô trưởng (C)". */
  name: string;
  symbol: string;
  /** Tay phải, thế gốc, bắt đầu từ quãng tám 4. */
  right: [number, number, number];
  quality: "trưởng" | "thứ";
}

/** Hình minh họa của một bước. */
export type Figure =
  | { kind: "staff"; clef: "treble" | "bass"; notes: StaffNote[]; caption?: string }
  | { kind: "hand"; hand: Hand; highlight?: Finger[]; caption?: string }
  | { kind: "keyboard"; keys: LessonKey[]; low: number; high: number; caption?: string };

/** Một bước lý thuyết: tiêu đề ngắn, nội dung 1-2 câu, hình minh họa, phím được đánh dấu trên bàn phím khi đang xem. */
export interface LessonStep {
  title: string;
  body: string;
  /** Phím minh họa cho riêng bước này (kèm số ngón). Không có thì dùng `show` của bài. */
  show?: LessonKey[];
  /** Hình minh họa; không có thì vẽ bàn phím nhỏ từ `show`. */
  figure?: Figure;
}

/** Câu đố nghe nốt rồi tìm phím: máy phát một nốt trong `pool`, người học bấm đúng phím. */
export interface Quiz {
  prompt: string;
  pool: number[];
  rounds: number;
}

export interface Lesson {
  id: string;
  title: string;
  /** Tóm tắt một dòng cho danh sách bài. */
  summary: string;
  /** Câu "hook" ngắn kiểu GenZ cho thẻ lộ trình (2026-11-29). */
  tagline?: string;
  steps: LessonStep[];
  /** Phím được đánh dấu sẵn trên bàn phím để minh họa (kèm ngón) khi không có bước nào được chọn. */
  show: LessonKey[];
  exercise?: Exercise;
  /** Bài hợp âm: người học chọn hợp âm để tập; hoàn thành bài khi bấm đúng `chordsToComplete` hợp âm khác nhau. */
  chords?: ChordDef[];
  chordsToComplete?: number;
  quiz?: Quiz;
}

const R = (midi: number, finger: Finger): LessonKey => ({ midi, hand: "right", finger });
const L = (midi: number, finger: Finger): LessonKey => ({ midi, hand: "left", finger });

const VI = ["Đô", "Đô#", "Rê", "Rê#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
const staffNote = (midi: number, type?: StaffNote["type"]): StaffNote => ({ midi, type, label: VI[midi % 12] });

/** Hợp âm ba trên phím trắng, thế gốc, tay phải từ quãng tám 4. */
export const TRIADS: ChordDef[] = [
  { id: "C", name: "Đô trưởng", symbol: "C", right: [60, 64, 67], quality: "trưởng" },
  { id: "Dm", name: "Rê thứ", symbol: "Dm", right: [62, 65, 69], quality: "thứ" },
  { id: "Em", name: "Mi thứ", symbol: "Em", right: [64, 67, 71], quality: "thứ" },
  { id: "F", name: "Fa trưởng", symbol: "F", right: [65, 69, 72], quality: "trưởng" },
  { id: "G", name: "Sol trưởng", symbol: "G", right: [67, 71, 74], quality: "trưởng" },
  { id: "Am", name: "La thứ", symbol: "Am", right: [69, 72, 76], quality: "thứ" },
];

/** Phím và ngón của hợp âm: tay phải 1-3-5 (quãng tám 4), tay trái 5-3-1 (thấp hơn một quãng tám). */
export function chordKeys(chord: ChordDef, hand: Hand): LessonKey[] {
  if (hand === "right") return [R(chord.right[0], 1), R(chord.right[1], 3), R(chord.right[2], 5)];
  return [L(chord.right[0] - 12, 5), L(chord.right[1] - 12, 3), L(chord.right[2] - 12, 1)];
}

const C_MAJOR_UP = [60, 62, 64, 65, 67, 69, 71, 72];
const C_MAJOR_FINGERS: Finger[] = [1, 2, 3, 1, 2, 3, 4, 5];

/** Thế Đô tay phải: ngón 1 trên Đô giữa tới ngón 5 trên Sol. */
const RIGHT_C_POSITION = [R(60, 1), R(62, 2), R(64, 3), R(65, 4), R(67, 5)];
/** Thế Đô tay trái: ngón 5 trên Đô 3 tới ngón 1 trên Sol 3. */
const LEFT_C_POSITION = [L(48, 5), L(50, 4), L(52, 3), L(53, 2), L(55, 1)];

/** Ode to Joy, câu đầu (Beethoven, Giao hưởng số 9, phạm vi công cộng), tay phải thế Đô. */
export const ODE_TO_JOY_PHRASE: LessonKey[] = [
  R(64, 3), R(64, 3), R(65, 4), R(67, 5), R(67, 5), R(65, 4), R(64, 3), R(62, 2),
  R(60, 1), R(60, 1), R(62, 2), R(64, 3), R(64, 3), R(62, 2), R(62, 2),
];

export const LESSONS: Lesson[] = [
  {
    id: "ten-not",
    title: "Bàn phím và tên nốt",
    summary: "Đô Rê Mi Fa Sol La Si, tìm nốt Đô trong 1 giây",
    tagline: "Làm quen 7 nốt “quốc dân”",
    steps: [
      {
        title: "7 nốt “quốc dân” trên phím trắng",
        body: "Phím trắng chỉ xoay vòng đúng 7 cái tên: Đô, Rê, Mi, Fa, Sol, La, Si (hệ chữ cái: C, D, E, F, G, A, B). Hết Si là quay lại Đô, nhưng cao hơn một quãng tám. Cả cây đàn cứ lặp như vậy, dễ thuộc như điệp khúc.",
        show: C_MAJOR_UP.map((m, i) => R(m, C_MAJOR_FINGERS[i])),
        figure: { kind: "keyboard", keys: C_MAJOR_UP.map((m, i) => R(m, C_MAJOR_FINGERS[i])), low: 60, high: 72, caption: "Một quãng tám từ Đô giữa" },
      },
      {
        title: "Mẹo tìm Đô trong 1 giây",
        body: "Nhìn phím đen: chúng đứng thành nhóm 2 và nhóm 3. Đô luôn là phím trắng nằm NGAY BÊN TRÁI nhóm 2 phím đen. Thấy nhóm 2 là thấy Đô, mẹo này xài được cả đời.",
        show: [R(48, 1), R(60, 1), R(72, 1), R(84, 1)],
        figure: { kind: "keyboard", keys: [R(48, 1), R(60, 1), R(72, 1), R(84, 1)], low: 48, high: 84, caption: "Mọi phím Đô trên bàn phím 3 quãng tám" },
      },
      {
        title: "Nốt trên khuông nhạc",
        body: "Trên khuông khóa Sol, Đô giữa (C4) nằm trên một dòng kẻ phụ ngay dưới khuông. Mỗi bậc đi lên là một nốt mới, xen kẽ dòng rồi khe. Bài tập bên dưới xuất phát từ chính Đô giữa này.",
        show: [R(60, 1)],
        figure: { kind: "staff", clef: "treble", notes: C_MAJOR_UP.map((m) => staffNote(m)), caption: "Đô Rê Mi Fa Sol La Si Đô trên khuông khóa Sol" },
      },
    ],
    show: [R(48, 1), R(60, 1), R(72, 1), R(84, 1)],
    exercise: {
      kind: "sequence",
      prompt: "Bấm lần lượt Đô Rê Mi Fa Sol La Si Đô, xuất phát từ Đô giữa. Phím nào cần bấm sẽ tự sáng lên, cứ theo ánh sáng mà đi.",
      steps: C_MAJOR_UP.map((m, i) => R(m, C_MAJOR_FINGERS[i])),
    },
    quiz: { prompt: "Nghe một nốt rồi bấm đúng phím đó (trong quãng tám từ Đô giữa). Test độ thính tai nào!", pool: C_MAJOR_UP, rounds: 3 },
  },
  {
    id: "so-ngon",
    title: "Số ngón tay và tư thế",
    summary: "Ngón 1 đến 5, tay phải thế Đô",
    tagline: "Ngồi chuẩn, tay xinh, đàn mượt",
    steps: [
      {
        title: "Mỗi ngón một số hiệu",
        body: "1 là ngón cái, 2 ngón trỏ, 3 ngón giữa, 4 ngón áp út, 5 ngón út. Hai tay đánh số y chang nhau. Số trong vòng tròn trên nốt rơi và trên phím chính là ngón bạn nên dùng, cứ follow là chuẩn bài.",
        show: RIGHT_C_POSITION,
        figure: { kind: "hand", hand: "right", caption: "Tay phải: ngón cái là 1, ngón út là 5" },
      },
      {
        title: "Tư thế chuẩn, đàn auto mượt",
        body: "Ngồi thẳng lưng, cổ tay ngang mặt phím, các ngón hơi cong như đang ôm một quả bóng nhỏ. Bấm bằng đầu ngón chứ đừng đè cả đốt: vừa đỡ mỏi tay, vừa ra tiếng đẹp.",
        show: RIGHT_C_POSITION,
        figure: { kind: "hand", hand: "right", highlight: [1, 2, 3, 4, 5], caption: "Các ngón cong tự nhiên, bấm bằng đầu ngón" },
      },
      {
        title: "Thế Đô tay phải",
        body: "Ngón 1 đặt trên Đô giữa, 2 trên Rê, 3 trên Mi, 4 trên Fa, 5 trên Sol. Mỗi ngón “phụ trách” đúng một phím, bàn tay đứng yên, không phải chạy đi đâu cả.",
        show: RIGHT_C_POSITION,
        figure: { kind: "keyboard", keys: RIGHT_C_POSITION, low: 60, high: 72, caption: "Thế Đô tay phải" },
      },
    ],
    show: RIGHT_C_POSITION,
    exercise: {
      kind: "sequence",
      prompt: "Đặt tay phải vào thế Đô, bấm lần lượt ngón 1 → 5 rồi đi ngược về 4, 3, 2, 1. Như leo cầu thang rồi xuống lại thôi.",
      steps: [R(60, 1), R(62, 2), R(64, 3), R(65, 4), R(67, 5), R(65, 4), R(64, 3), R(62, 2), R(60, 1)],
    },
    quiz: { prompt: "Nghe một nốt trong thế Đô rồi bấm đúng phím.", pool: [60, 62, 64, 65, 67], rounds: 3 },
  },
  {
    id: "tay-trai",
    title: "Tay trái",
    summary: "Thế Đô tay trái, ngón 5 đến 1",
    tagline: "Unlock bàn tay còn lại",
    steps: [
      {
        title: "Tay trái là bản soi gương của tay phải",
        body: "Tay trái đặt thấp hơn một quãng tám, ngón út (5) nằm bên trái: ngón 5 trên Đô 3, ngón 4 trên Rê, 3 trên Mi, 2 trên Fa, ngón cái (1) trên Sol.",
        show: LEFT_C_POSITION,
        figure: { kind: "hand", hand: "left", caption: "Tay trái: ngón út (5) ở ngoài cùng bên trái" },
      },
      {
        title: "Khóa Fa, sân nhà của tay trái",
        body: "Nốt tay trái thường được ghi trên khuông khóa Fa (ký hiệu có hai chấm). Đô 3 nằm ở khe thứ hai từ dưới lên; còn Đô giữa nằm trên dòng kẻ phụ phía TRÊN khuông này.",
        show: LEFT_C_POSITION,
        figure: { kind: "staff", clef: "bass", notes: [48, 50, 52, 53, 55].map((m) => staffNote(m)), caption: "Đô Rê Mi Fa Sol của tay trái trên khuông khóa Fa" },
      },
      {
        title: "Tay trái đệm, tay phải hát",
        body: "Tay trái thường lo phần đệm (nốt trầm, hợp âm), tay phải hát giai điệu. Quy ước màu ở Aurora: tay trái màu cam, tay phải màu xanh, nhìn là biết ai làm gì.",
        show: [...LEFT_C_POSITION, ...RIGHT_C_POSITION],
        figure: { kind: "keyboard", keys: [...LEFT_C_POSITION, ...RIGHT_C_POSITION], low: 48, high: 72, caption: "Hai tay ở thế Đô, cách nhau một quãng tám" },
      },
    ],
    show: LEFT_C_POSITION,
    exercise: {
      kind: "sequence",
      prompt: "Tay trái bấm lần lượt Đô Rê Mi Fa Sol (ngón 5, 4, 3, 2, 1) rồi đi ngược về Đô.",
      steps: [L(48, 5), L(50, 4), L(52, 3), L(53, 2), L(55, 1), L(53, 2), L(52, 3), L(50, 4), L(48, 5)],
    },
    quiz: { prompt: "Nghe một nốt trầm rồi bấm đúng phím bên tay trái.", pool: [48, 50, 52, 53, 55], rounds: 3 },
  },
  {
    id: "phim-den",
    title: "Phím đen: thăng và giáng",
    summary: "Đô thăng cũng chính là Rê giáng",
    tagline: "Một phím, hai danh tính",
    steps: [
      {
        title: "Nửa cung, bước nhỏ nhất",
        body: "Hai phím liền nhau (kể cả phím đen) cách nhau nửa cung. Phím đen bên phải một phím trắng là nốt THĂNG của phím trắng đó (ký hiệu #), phím đen bên trái là nốt GIÁNG của phím trắng bên phải nó.",
        show: [R(60, 1), R(61, 2), R(62, 1)],
        figure: { kind: "keyboard", keys: [R(60, 1), R(61, 2), R(62, 1)], low: 60, high: 72, caption: "Đô, Đô thăng, Rê: mỗi bước nửa cung" },
      },
      {
        title: "Dấu thăng trên khuông",
        body: "Trên khuông nhạc, dấu thăng (#) đặt trước nốt làm nốt đó cao thêm nửa cung: Đô thăng ghi ở đúng vị trí của Đô, có dấu # phía trước.",
        show: [R(61, 2), R(63, 3)],
        figure: { kind: "staff", clef: "treble", notes: [60, 61, 62, 63, 64].map((m) => staffNote(m)), caption: "Đô, Đô#, Rê, Rê#, Mi trên khuông" },
      },
      {
        title: "Một phím, hai danh tính",
        body: "Phím đen giữa Đô và Rê vừa là Đô thăng (C#) vừa là Rê giáng (Db), kiểu có thêm nickname vậy. Lưu ý: giữa Mi–Fa và Si–Đô không có phím đen, hai cặp này vốn chỉ cách nhau nửa cung.",
        show: [R(61, 2), R(63, 3), R(64, 3), R(65, 1)],
        figure: { kind: "keyboard", keys: [R(61, 2), R(63, 3), R(64, 3), R(65, 1)], low: 60, high: 72, caption: "Mi và Fa liền nhau, không có phím đen ở giữa" },
      },
    ],
    show: [R(61, 2), R(63, 3)],
    exercise: {
      kind: "sequence",
      prompt: "Bấm lần lượt Đô, Đô thăng, Rê, Rê thăng, Mi: đi từng nửa cung một.",
      steps: [R(60, 1), R(61, 2), R(62, 1), R(63, 2), R(64, 3)],
    },
    quiz: { prompt: "Nghe một nốt (có thể là phím đen nha) rồi bấm đúng phím.", pool: [60, 61, 62, 63, 64, 65, 66], rounds: 3 },
  },
  {
    id: "hop-am",
    title: "Hợp âm ba (C, G, F, Am...)",
    summary: "Bấm một, cách một; ngón 1-3-5",
    tagline: "Combo 3 nốt cực cuốn",
    steps: [
      {
        title: "Hợp âm là gì?",
        body: "Hợp âm là nhiều nốt vang cùng lúc. Hợp âm ba gồm nốt gốc, nốt cách gốc một quãng 3 và nốt cách gốc một quãng 5. Công thức trên phím trắng: bấm một, bỏ một, bấm một, bỏ một, bấm một. Ez!",
        show: chordKeys(TRIADS[0], "right"),
        figure: { kind: "keyboard", keys: chordKeys(TRIADS[0], "right"), low: 60, high: 72, caption: "Đô trưởng (C): Đô, Mi, Sol" },
      },
      {
        title: "Ví dụ: Sol trưởng (G)",
        body: "Sol trưởng = Sol, Si, Rê. Tay phải: ngón 1 (cái) trên Sol, ngón 3 (giữa) trên Si, ngón 5 (út) trên Rê. Tay trái bấm cùng ba nốt thấp hơn một quãng tám bằng ngón 5, 3, 1.",
        show: [...chordKeys(TRIADS[4], "right"), ...chordKeys(TRIADS[4], "left")],
        figure: { kind: "staff", clef: "treble", notes: [67, 71, 74].map((m) => staffNote(m)), caption: "Ba nốt của Sol trưởng xếp chồng cách một bậc" },
      },
      {
        title: "Trưởng thì sáng, thứ thì deep",
        body: "Hợp âm trưởng nghe tươi sáng (C, F, G), hợp âm thứ nghe deep hơn (Dm, Em, Am). Bí mật nằm ở nốt giữa: hợp âm thứ có nốt giữa thấp hơn nửa cung so với hợp âm trưởng cùng gốc.",
        show: [...chordKeys(TRIADS[0], "right"), ...chordKeys(TRIADS[5], "right")],
        figure: { kind: "keyboard", keys: [...chordKeys(TRIADS[0], "right"), ...chordKeys(TRIADS[5], "right")], low: 60, high: 79, caption: "Đô trưởng (C) và La thứ (Am)" },
      },
    ],
    show: [],
    chords: TRIADS,
    chordsToComplete: 3,
  },
  {
    id: "nhip-truong-do",
    title: "Nhịp và trường độ",
    summary: "Phách, nốt tròn trắng đen, ô nhịp 4/4",
    tagline: "Bắt beat như producer",
    steps: [
      {
        title: "Phách: nhịp tim của bài nhạc",
        body: "Nhạc chạy theo một nhịp đập đều gọi là phách, giống tiếng máy gõ nhịp. Nhịp 4/4 có 4 phách mỗi ô nhịp, phách 1 mạnh nhất. Bạn gật gù theo beat là đang đếm phách rồi đó.",
        show: [],
        figure: { kind: "staff", clef: "treble", notes: [1, 2, 3, 4].map((n) => ({ midi: 67, type: "quarter" as const, label: String(n) })), caption: "Một ô nhịp 4/4: bốn nốt đen, mỗi nốt một phách" },
      },
      {
        title: "Hình nốt cho biết độ dài",
        body: "Nốt tròn (rỗng, không đuôi) ngân 4 phách; nốt trắng (rỗng, có đuôi) 2 phách; nốt đen (đặc, có đuôi) 1 phách; móc đơn (có một móc) nửa phách. Hai móc đơn bằng một nốt đen.",
        show: [],
        figure: {
          kind: "staff",
          clef: "treble",
          notes: [
            { midi: 67, type: "whole", label: "Tròn: 4" },
            { midi: 67, type: "half", label: "Trắng: 2" },
            { midi: 67, type: "half", label: "Trắng: 2" },
            { midi: 67, type: "quarter", label: "Đen: 1" },
            { midi: 67, type: "quarter", label: "Đen: 1" },
            { midi: 67, type: "eighth", label: "Móc" },
            { midi: 67, type: "eighth", label: "Móc" },
            { midi: 67, type: "quarter", label: "Đen: 1" },
          ],
          caption: "Mỗi ô nhịp đều đủ 4 phách dù hình nốt khác nhau",
        },
      },
      {
        title: "Đọc một câu nhạc",
        body: "Câu đầu của Ode to Joy có 15 nốt: 12 nốt đen, rồi nốt đen chấm dôi, móc đơn và kết bằng nốt trắng. Để dễ tập, bài này chơi toàn nốt đen: mỗi nốt một phách, 4 nốt một ô nhịp.",
        show: ODE_TO_JOY_PHRASE.slice(0, 8),
        figure: { kind: "staff", clef: "treble", notes: ODE_TO_JOY_PHRASE.slice(0, 8).map((k) => staffNote(k.midi)), caption: "Hai ô nhịp đầu của Ode to Joy" },
      },
    ],
    show: [],
    exercise: {
      kind: "rhythm",
      prompt: `Máy gõ nhịp ${DEFAULT_RHYTHM.bpm} BPM, đếm vào ${DEFAULT_RHYTHM.countIn} phách rồi bạn bấm BẤT KỲ phím nào đúng lúc tiếng gõ trong ${DEFAULT_RHYTHM.beats} phách. Trúng từ 6/8 phách là qua màn.`,
      def: DEFAULT_RHYTHM,
    },
  },
  {
    id: "bai-hat-dau-tien",
    title: "Bài hát đầu tiên",
    summary: "Câu đầu Ode to Joy bằng tay phải",
    tagline: "Ode to Joy, màn debut của bạn",
    steps: [
      {
        title: "Nốt rơi là gì?",
        body: "Ở trang Học bài, mỗi nốt là một thanh rơi từ trên xuống bàn phím; chạm đáy là lúc bấm. Thanh dài là nốt ngân lâu. Số trong vòng tròn là ngón nên dùng; màu xanh là tay phải, màu cam là tay trái.",
        show: RIGHT_C_POSITION,
        figure: { kind: "keyboard", keys: RIGHT_C_POSITION, low: 60, high: 72, caption: "Tay phải đặt sẵn ở thế Đô trước khi bài chạy" },
      },
      {
        title: "Chế độ Chờ nốt, không sợ bị bỏ lại",
        body: "Mới chơi thì bật chế độ Chờ nốt: bài chỉ chạy tiếp khi bạn bấm đúng nốt, không sợ trôi mất. Quen tay rồi mới chuyển sang Chấm điểm để đo cả nhịp.",
        show: RIGHT_C_POSITION,
        figure: { kind: "staff", clef: "treble", notes: ODE_TO_JOY_PHRASE.slice(0, 8).map((k) => staffNote(k.midi)), caption: "Mi Mi Fa Sol Sol Fa Mi Rê" },
      },
      {
        title: "Câu đầu Ode to Joy",
        body: "Beethoven viết giai điệu này chỉ với 5 nốt của thế Đô: Mi Mi Fa Sol Sol Fa Mi Rê, Đô Đô Rê Mi Mi Rê Rê. Ngón 3 mở màn trên Mi, ngón 1 trên Đô, ngón 5 trên Sol. Debut thôi!",
        show: ODE_TO_JOY_PHRASE,
        figure: { kind: "staff", clef: "treble", notes: ODE_TO_JOY_PHRASE.map((k) => staffNote(k.midi)), caption: "Câu đầu Ode to Joy, toàn nốt đen cho dễ tập" },
      },
    ],
    show: RIGHT_C_POSITION,
    exercise: {
      kind: "sequence",
      prompt: "Bấm lần lượt câu đầu Ode to Joy bằng tay phải ở thế Đô: Mi Mi Fa Sol Sol Fa Mi Rê, Đô Đô Rê Mi Mi Rê Rê.",
      steps: ODE_TO_JOY_PHRASE,
    },
    quiz: { prompt: "Nghe một nốt trong thế Đô rồi bấm đúng phím.", pool: [60, 62, 64, 65, 67], rounds: 3 },
  },
];

export const LESSON_IDS: string[] = LESSONS.map((l) => l.id);

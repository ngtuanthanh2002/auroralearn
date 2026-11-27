export type Hand = "left" | "right";

export interface KeyNote {
  midi: number;
  hand: Hand;
  finger: number;
}

export type NoteType = "whole" | "half" | "quarter" | "eighth";

export interface StaffNote {
  midi: number;
  type?: NoteType;
  label?: string;
}

export type Figure =
  | { kind: "keyboard"; keys: KeyNote[]; low: number; high: number; caption: string }
  | { kind: "staff"; clef: "treble" | "bass"; notes: StaffNote[]; caption: string }
  | { kind: "hand"; hand: Hand; highlight?: number[]; caption: string };

export interface LessonStep {
  title: string;
  body: string;
  figure: Figure;
}

export interface Chord {
  id: string;
  name: string;
  symbol: string;
  right: [number, number, number];
  quality: "trưởng" | "thứ";
}

export interface RhythmDef {
  bpm: number;
  countIn: number;
  beats: number;
  toleranceSec: number;
}

export type Exercise =
  | { kind: "sequence"; prompt: string; steps: KeyNote[] }
  | { kind: "rhythm"; prompt: string; def: RhythmDef };

export interface Quiz {
  prompt: string;
  pool: number[];
  rounds: number;
}

export type LessonIcon = "keys" | "hand" | "hand-left" | "sharp" | "chord" | "beat" | "song";

export interface Lesson {
  id: string;
  /** tên đầy đủ, dùng làm tiêu đề bài */
  title: string;
  /** tên ngắn cho thẻ lộ trình */
  short: string;
  /** câu "hook" kiểu GenZ */
  tagline: string;
  summary: string;
  icon: LessonIcon;
  steps: LessonStep[];
  /** phím gợi ý mặc định trên đàn */
  show: KeyNote[];
  exercise?: Exercise;
  quiz?: Quiz;
  chords?: Chord[];
  chordsToComplete?: number;
}

/* ───────────── helpers ───────────── */
const R = (midi: number, finger: number): KeyNote => ({ midi, hand: "right", finger });
const L = (midi: number, finger: number): KeyNote => ({ midi, hand: "left", finger });
const S = (midi: number, type?: NoteType, label?: string): StaffNote => ({ midi, type, label });

export const CHORDS: Chord[] = [
  { id: "C", name: "Đô trưởng", symbol: "C", right: [60, 64, 67], quality: "trưởng" },
  { id: "Dm", name: "Rê thứ", symbol: "Dm", right: [62, 65, 69], quality: "thứ" },
  { id: "Em", name: "Mi thứ", symbol: "Em", right: [64, 67, 71], quality: "thứ" },
  { id: "F", name: "Fa trưởng", symbol: "F", right: [65, 69, 72], quality: "trưởng" },
  { id: "G", name: "Sol trưởng", symbol: "G", right: [67, 71, 74], quality: "trưởng" },
  { id: "Am", name: "La thứ", symbol: "Am", right: [69, 72, 76], quality: "thứ" },
];

/** Ngón 1-3-5 cho tay phải, 5-3-1 cho tay trái (thấp hơn 1 quãng tám). */
export function chordKeys(chord: Chord, hand: Hand): KeyNote[] {
  const [a, b, c] = chord.right;
  return hand === "right" ? [R(a, 1), R(b, 3), R(c, 5)] : [L(a - 12, 5), L(b - 12, 3), L(c - 12, 1)];
}

const C_MAJOR = [60, 62, 64, 65, 67, 69, 71, 72];
const C_FINGERS = [1, 2, 3, 1, 2, 3, 4, 5];
const RIGHT_C_POS = [R(60, 1), R(62, 2), R(64, 3), R(65, 4), R(67, 5)];
const LEFT_C_POS = [L(48, 5), L(50, 4), L(52, 3), L(53, 2), L(55, 1)];
const ODE = [
  R(64, 3), R(64, 3), R(65, 4), R(67, 5), R(67, 5), R(65, 4), R(64, 3), R(62, 2),
  R(60, 1), R(60, 1), R(62, 2), R(64, 3), R(64, 3), R(62, 2), R(62, 2),
];

export const RHYTHM: RhythmDef = { bpm: 80, countIn: 4, beats: 8, toleranceSec: 0.15 };

/* ───────────── 7 level ───────────── */
export const LESSONS: Lesson[] = [
  {
    id: "ten-not",
    title: "Bàn phím và tên nốt",
    short: "Bàn phím & tên nốt",
    tagline: "Làm quen 7 nốt “quốc dân”",
    summary: "Đô Rê Mi Fa Sol La Si, tìm nốt Đô trong 1 giây",
    icon: "keys",
    steps: [
      {
        title: "7 nốt “quốc dân” trên phím trắng",
        body: "Phím trắng chỉ xoay vòng đúng 7 cái tên: Đô, Rê, Mi, Fa, Sol, La, Si (hệ chữ cái: C, D, E, F, G, A, B). Hết Si là quay lại Đô, nhưng cao hơn một quãng tám. Cả cây đàn cứ lặp như vậy, dễ thuộc như điệp khúc.",
        figure: { kind: "keyboard", keys: C_MAJOR.map((m, i) => R(m, C_FINGERS[i])), low: 60, high: 72, caption: "Một quãng tám tính từ Đô giữa" },
      },
      {
        title: "Mẹo tìm Đô trong 1 giây",
        body: "Nhìn phím đen: chúng đứng thành nhóm 2 và nhóm 3. Đô luôn là phím trắng nằm NGAY BÊN TRÁI nhóm 2 phím đen. Thấy nhóm 2 là thấy Đô, mẹo này xài được cả đời.",
        figure: { kind: "keyboard", keys: [R(48, 1), R(60, 1), R(72, 1), R(84, 1)], low: 48, high: 84, caption: "Mọi phím Đô trên 3 quãng tám" },
      },
      {
        title: "Nốt trên khuông nhạc",
        body: "Trên khuông khóa Sol, Đô giữa (C4) nằm trên một dòng kẻ phụ ngay dưới khuông. Mỗi bậc đi lên là một nốt mới, xen kẽ dòng rồi khe. Bài tập bên dưới xuất phát từ chính Đô giữa này.",
        figure: { kind: "staff", clef: "treble", notes: C_MAJOR.map((m) => S(m)), caption: "Đô → Đô trên khuông khóa Sol" },
      },
    ],
    show: [R(48, 1), R(60, 1), R(72, 1), R(84, 1)],
    exercise: {
      kind: "sequence",
      prompt: "Bấm lần lượt Đô Rê Mi Fa Sol La Si Đô, xuất phát từ Đô giữa. Phím nào cần bấm sẽ tự sáng lên, cứ theo ánh sáng mà đi.",
      steps: C_MAJOR.map((m, i) => R(m, C_FINGERS[i])),
    },
    quiz: { prompt: "Nghe một nốt rồi bấm đúng phím đó (trong quãng tám từ Đô giữa). Test độ thính tai nào!", pool: C_MAJOR, rounds: 3 },
  },
  {
    id: "so-ngon",
    title: "Số ngón tay và tư thế",
    short: "Số ngón & tư thế",
    tagline: "Ngồi chuẩn, tay xinh, đàn mượt",
    summary: "Ngón 1 đến 5, tay phải thế Đô",
    icon: "hand",
    steps: [
      {
        title: "Mỗi ngón một số hiệu",
        body: "1 là ngón cái, 2 ngón trỏ, 3 ngón giữa, 4 ngón áp út, 5 ngón út. Hai tay đánh số y chang nhau. Số trong vòng tròn trên phím chính là ngón bạn nên dùng, cứ follow là chuẩn bài.",
        figure: { kind: "hand", hand: "right", caption: "Tay phải: ngón cái là 1, ngón út là 5" },
      },
      {
        title: "Tư thế chuẩn, đàn auto mượt",
        body: "Ngồi thẳng lưng, cổ tay ngang mặt phím, các ngón hơi cong như đang ôm một quả bóng nhỏ. Bấm bằng đầu ngón chứ đừng đè cả đốt: vừa đỡ mỏi tay, vừa ra tiếng đẹp.",
        figure: { kind: "hand", hand: "right", highlight: [1, 2, 3, 4, 5], caption: "Các ngón cong tự nhiên, bấm bằng đầu ngón" },
      },
      {
        title: "Thế Đô tay phải",
        body: "Ngón 1 đặt trên Đô giữa, 2 trên Rê, 3 trên Mi, 4 trên Fa, 5 trên Sol. Mỗi ngón “phụ trách” đúng một phím, bàn tay đứng yên, không phải chạy đi đâu cả.",
        figure: { kind: "keyboard", keys: RIGHT_C_POS, low: 60, high: 72, caption: "Thế Đô tay phải" },
      },
    ],
    show: RIGHT_C_POS,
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
    short: "Tay trái",
    tagline: "Unlock bàn tay còn lại",
    summary: "Thế Đô tay trái, ngón 5 đến 1",
    icon: "hand-left",
    steps: [
      {
        title: "Tay trái là bản soi gương của tay phải",
        body: "Tay trái đặt thấp hơn một quãng tám, ngón út (5) nằm ngoài cùng bên trái: ngón 5 trên Đô 3, ngón 4 trên Rê, 3 trên Mi, 2 trên Fa, ngón cái (1) trên Sol.",
        figure: { kind: "hand", hand: "left", caption: "Tay trái: ngón út (5) ở ngoài cùng bên trái" },
      },
      {
        title: "Khóa Fa, sân nhà của tay trái",
        body: "Nốt tay trái thường được ghi trên khuông khóa Fa (ký hiệu có hai chấm). Đô 3 nằm ở khe thứ hai từ dưới lên; còn Đô giữa nằm trên dòng kẻ phụ phía TRÊN khuông này.",
        figure: { kind: "staff", clef: "bass", notes: [48, 50, 52, 53, 55].map((m) => S(m)), caption: "Đô Rê Mi Fa Sol của tay trái trên khuông khóa Fa" },
      },
      {
        title: "Tay trái đệm, tay phải hát",
        body: "Tay trái thường lo phần đệm (nốt trầm, hợp âm), tay phải hát giai điệu. Quy ước màu ở Aurora: tay trái màu cam, tay phải màu xanh, nhìn là biết ai làm gì.",
        figure: { kind: "keyboard", keys: [...LEFT_C_POS, ...RIGHT_C_POS], low: 48, high: 72, caption: "Hai tay ở thế Đô, cách nhau một quãng tám" },
      },
    ],
    show: LEFT_C_POS,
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
    short: "Phím đen: thăng & giáng",
    tagline: "Một phím, hai danh tính",
    summary: "Đô thăng cũng chính là Rê giáng",
    icon: "sharp",
    steps: [
      {
        title: "Nửa cung, bước nhỏ nhất",
        body: "Hai phím sát nhau (tính cả phím đen) cách nhau nửa cung. Phím đen bên PHẢI một phím trắng là nốt THĂNG (#) của phím trắng đó; phím đen bên TRÁI là nốt GIÁNG (b) của phím trắng bên phải nó.",
        figure: { kind: "keyboard", keys: [R(60, 1), R(61, 2), R(62, 1)], low: 60, high: 72, caption: "Đô, Đô thăng, Rê: mỗi bước nửa cung" },
      },
      {
        title: "Dấu thăng trên khuông",
        body: "Trên khuông nhạc, dấu thăng (#) đứng trước nốt nào thì nốt đó cao thêm nửa cung. Đô thăng vẫn nằm đúng vị trí của Đô, chỉ có thêm dấu # phía trước.",
        figure: { kind: "staff", clef: "treble", notes: [60, 61, 62, 63, 64].map((m) => S(m)), caption: "Đô, Đô#, Rê, Rê#, Mi trên khuông" },
      },
      {
        title: "Một phím, hai danh tính",
        body: "Phím đen giữa Đô và Rê vừa là Đô thăng (C#) vừa là Rê giáng (Db), kiểu có thêm nickname vậy. Lưu ý: giữa Mi–Fa và Si–Đô không có phím đen, hai cặp này vốn chỉ cách nhau nửa cung.",
        figure: { kind: "keyboard", keys: [R(61, 2), R(63, 3), R(64, 3), R(65, 1)], low: 60, high: 72, caption: "Mi và Fa sát nhau, không có phím đen ở giữa" },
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
    short: "Hợp âm ba",
    tagline: "Combo 3 nốt cực cuốn",
    summary: "Bấm một, bỏ một; ngón 1-3-5",
    icon: "chord",
    steps: [
      {
        title: "Hợp âm là gì?",
        body: "Hợp âm là nhiều nốt vang cùng lúc. Hợp âm ba gồm nốt gốc, nốt cách gốc một quãng 3 và nốt cách gốc một quãng 5. Công thức trên phím trắng: bấm một, bỏ một, bấm một, bỏ một, bấm một. Ez!",
        figure: { kind: "keyboard", keys: chordKeys(CHORDS[0], "right"), low: 60, high: 72, caption: "Đô trưởng (C): Đô, Mi, Sol" },
      },
      {
        title: "Ví dụ: Sol trưởng (G)",
        body: "Sol trưởng = Sol, Si, Rê. Tay phải: ngón 1 (cái) trên Sol, ngón 3 (giữa) trên Si, ngón 5 (út) trên Rê. Tay trái bấm đúng ba nốt đó nhưng thấp hơn một quãng tám, bằng ngón 5, 3, 1.",
        figure: { kind: "staff", clef: "treble", notes: [67, 71, 74].map((m) => S(m)), caption: "Ba nốt của Sol trưởng xếp chồng cách một bậc" },
      },
      {
        title: "Trưởng thì sáng, thứ thì deep",
        body: "Hợp âm trưởng nghe tươi sáng (C, F, G), hợp âm thứ nghe deep hơn (Dm, Em, Am). Bí mật nằm ở nốt giữa: hợp âm thứ có nốt giữa thấp hơn nửa cung so với hợp âm trưởng cùng gốc.",
        figure: { kind: "keyboard", keys: [...chordKeys(CHORDS[0], "right"), ...chordKeys(CHORDS[5], "right")], low: 60, high: 79, caption: "Đô trưởng (C) và La thứ (Am)" },
      },
    ],
    show: [],
    chords: CHORDS,
    chordsToComplete: 3,
  },
  {
    id: "nhip-truong-do",
    title: "Nhịp và trường độ",
    short: "Nhịp & trường độ",
    tagline: "Bắt beat như producer",
    summary: "Phách, nốt tròn, trắng, đen; ô nhịp 4/4",
    icon: "beat",
    steps: [
      {
        title: "Phách: nhịp tim của bài nhạc",
        body: "Nhạc chạy theo một nhịp đập đều gọi là phách, giống tiếng máy gõ nhịp. Nhịp 4/4 có 4 phách mỗi ô nhịp, phách 1 mạnh nhất. Bạn gật gù theo beat là đang đếm phách rồi đó.",
        figure: { kind: "staff", clef: "treble", notes: [1, 2, 3, 4].map((n) => S(67, "quarter", String(n))), caption: "Một ô nhịp 4/4: bốn nốt đen, mỗi nốt một phách" },
      },
      {
        title: "Hình nốt cho biết độ dài",
        body: "Nốt tròn (rỗng, không đuôi) ngân 4 phách; nốt trắng (rỗng, có đuôi) 2 phách; nốt đen (đặc, có đuôi) 1 phách; móc đơn (có một móc) nửa phách. Hai móc đơn bằng đúng một nốt đen.",
        figure: {
          kind: "staff",
          clef: "treble",
          notes: [
            S(67, "whole", "Tròn: 4"),
            S(67, "half", "Trắng: 2"),
            S(67, "half", "Trắng: 2"),
            S(67, "quarter", "Đen: 1"),
            S(67, "quarter", "Đen: 1"),
            S(67, "eighth", "Móc"),
            S(67, "eighth", "Móc"),
            S(67, "quarter", "Đen: 1"),
          ],
          caption: "Ô nhịp nào cũng đủ 4 phách, dù hình nốt khác nhau",
        },
      },
      {
        title: "Đọc một câu nhạc",
        body: "Câu đầu Ode to Joy có 15 nốt: 12 nốt đen, rồi nốt đen chấm dôi, móc đơn và kết bằng nốt trắng. Cho dễ tập, ở đây mình chơi toàn nốt đen: mỗi nốt một phách, 4 nốt một ô nhịp.",
        figure: { kind: "staff", clef: "treble", notes: ODE.slice(0, 8).map((k) => S(k.midi)), caption: "Hai ô nhịp đầu của Ode to Joy" },
      },
    ],
    show: [],
    exercise: {
      kind: "rhythm",
      prompt: `Máy gõ nhịp ${RHYTHM.bpm} BPM, đếm vào ${RHYTHM.countIn} phách rồi bạn bấm BẤT KỲ phím nào đúng lúc tiếng gõ trong ${RHYTHM.beats} phách. Trúng từ 6/8 phách là qua màn.`,
      def: RHYTHM,
    },
  },
  {
    id: "bai-hat-dau-tien",
    title: "Bài hát đầu tiên",
    short: "Bài hát đầu tiên",
    tagline: "Ode to Joy, màn debut của bạn",
    summary: "Câu đầu Ode to Joy bằng tay phải",
    icon: "song",
    steps: [
      {
        title: "Nốt rơi là gì?",
        body: "Ở trang Học bài, mỗi nốt là một thanh rơi từ trên xuống bàn phím; chạm đáy là lúc bấm. Thanh càng dài thì nốt ngân càng lâu. Số trong vòng tròn là ngón nên dùng; xanh là tay phải, cam là tay trái.",
        figure: { kind: "keyboard", keys: RIGHT_C_POS, low: 60, high: 72, caption: "Tay phải đặt sẵn ở thế Đô trước khi bài chạy" },
      },
      {
        title: "Chế độ Chờ nốt, không sợ bị bỏ lại",
        body: "Mới chơi thì bật chế độ Chờ nốt: bài chỉ chạy tiếp khi bạn bấm đúng nốt, không sợ trôi mất. Quen tay rồi mới chuyển sang Chấm điểm để đo cả nhịp.",
        figure: { kind: "staff", clef: "treble", notes: ODE.slice(0, 8).map((k) => S(k.midi)), caption: "Mi Mi Fa Sol Sol Fa Mi Rê" },
      },
      {
        title: "Câu đầu Ode to Joy",
        body: "Beethoven viết giai điệu này chỉ với 5 nốt của thế Đô: Mi Mi Fa Sol Sol Fa Mi Rê, Đô Đô Rê Mi Mi Rê Rê. Ngón 3 mở màn trên Mi, ngón 1 trên Đô, ngón 5 trên Sol. Debut thôi!",
        figure: { kind: "staff", clef: "treble", notes: ODE.map((k) => S(k.midi)), caption: "Câu đầu Ode to Joy, toàn nốt đen cho dễ tập" },
      },
    ],
    show: RIGHT_C_POS,
    exercise: {
      kind: "sequence",
      prompt: "Chơi câu đầu Ode to Joy bằng tay phải ở thế Đô: Mi Mi Fa Sol Sol Fa Mi Rê, Đô Đô Rê Mi Mi Rê Rê.",
      steps: ODE,
    },
    quiz: { prompt: "Nghe một nốt trong thế Đô rồi bấm đúng phím.", pool: [60, 62, 64, 65, 67], rounds: 3 },
  },
];

export const LESSON_IDS = LESSONS.map((l) => l.id);

/** Bài thứ `index` mở khi mọi bài trước đã xong. */
export function isUnlocked(index: number, completed: Set<string>) {
  for (let i = 0; i < index; i++) if (!completed.has(LESSON_IDS[i])) return false;
  return true;
}

export function firstIncomplete(completed: Set<string>) {
  const i = LESSON_IDS.findIndex((id) => !completed.has(id));
  return i === -1 ? LESSONS.length - 1 : i;
}

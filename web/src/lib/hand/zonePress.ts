import { hitTestKey, type KeyboardLayout } from "@/lib/music/notes";
import type { Finger, Hand } from "@/lib/song/types";
import type { FingertipOnKeyboard } from "./fingerKeyMapper";

/**
 * Chế độ "Trên không": nhấn phím bằng VẠCH NHẤN (user duyệt 2026-09-15, thay hẳn cách đoán nhấn theo vận tốc ngón).
 * Lý do: camera 2D không đo được lúc chạm phím (đo trên PianoVAM: đoán theo vận tốc bắt đúng gần 0) → cho người chơi tự
 * điều khiển bằng một vạch nhìn thấy được.
 *
 * Mặt phẳng phím (homography của khung vàng): y = 0 ở cạnh trên (vạch nhấn), y = 1 ở cạnh dưới.
 * - Một ngón chỉ được nhấn khi đã SẴN SÀNG: phải được thấy cao hơn vạch ít nhất `armMargin` trước đó. Đầu ngón đi xuống
 *   sâu quá vạch `enterMargin` → nhấn, rồi hết sẵn sàng.
 * - Ngón xuất hiện sẵn trong khung (vừa đưa tay vào hình), đi từ dưới lên, hoặc lọt vào khung từ hai bên thì KHÔNG nhấn
 *   (khách báo 2026-09-19: vừa giơ tay lên chưa nhấn đã có tiếng, do ngón cái nằm sẵn trong khung). Ngón đó phải nhấc lên
 *   quá vạch rồi mới nhấn được.
 * - Đang nhấn: nhả khi nhấc lên quá vạch (y < -exitMargin), ra ngoài hai bên, xuống quá cạnh dưới (y > bottomLimit),
 *   hoặc ngón không còn trong danh sách (mất tay). Ba trường hợp sau phải nhấc lên quá vạch mới nhấn lại.
 * - Phím chọn CHỈ theo vị trí ngang `keyUnderX`: ưu tiên phím đen nếu đầu ngón nằm trong bề ngang phím đen. Nếu chọn theo
 *   cả độ sâu, ngón đi xuống nhanh có thể rơi vào phím đen hoặc trắng tùy khung hình đầu tiên → không đoán trước được.
 * - Trượt ngang sang phím khác khi đang nhấn: đổi phím sau `switchFrames` khung liên tiếp (chống rung ở ranh giới phím).
 *
 * CHỐNG RUNG (khách báo 2026-09-19 đợt 2: "đưa tay lên 1 lát nó cũng loạn"). Vị trí đầu ngón MediaPipe trả về dao động
 * vài phần trăm chiều cao khung mỗi khung hình, nên ngón giữ yên sát vạch liên tục vượt qua rồi lùi lại vạch nếu hai
 * ngưỡng vào/ra quá sát nhau. Ba lớp chặn:
 *   1. Vùng chết giữa ngưỡng nhấn (`enterMargin`) và ngưỡng nhả (`exitMargin`) đủ rộng.
 *   2. Phải lên cao hơn vạch `armMargin` mới được tính là sẵn sàng trở lại (không chỉ cần "qua vạch").
 *   3. Thời gian tối thiểu: đã nhấn thì giữ ít nhất `minPressSec` trước khi cho nhả vì nhấc tay; sau khi nhả phải chờ
 *      `minReleaseSec` mới nhấn lại. Mất tay / ra khỏi khung vẫn nhả ngay (kẹt tiếng khó chịu hơn).
 * Ngưỡng là giá trị khởi điểm; chưa đo với người dùng thật.
 *
 * NGÓN CÁI (khách báo 2026-11-22: "ngón cái lùn hơn mấy ngón kia, nên mấy ngón kia thì vừa tầm mà ngón cái nó cấn, nhấn
 * từ trên xuống là bên ngón cái nó không nhận"). Đầu ngón cái luôn nằm cao hơn đầu các ngón khác khi bàn tay hạ xuống,
 * nên (1) luật ngón dính theo `leadGap` luôn coi ngón cái là ngón bị kéo theo -> ngón cái được MIỄN luật này
 * (`leadExempt`); (2) ngón cái tới vạch chậm hơn các ngón khác -> cộng thêm độ lệch `fingerOffsets` đo được bằng bước
 * hiệu chỉnh (đặt cả 5 đầu ngón ngang vạch 2 giây) để vạch của ngón cái cao hơn đúng bằng phần nó ngắn hơn.
 *
 * HỢP ÂM (khách 2026-11-22: "tay trái mình đàn hợp âm, mà hiện web chưa có bấm 3 ngón trái 1 lần được"): tay đang được
 * bài yêu cầu bấm từ 2 nốt trở lên (`chordHands`) được hạ nhiều ngón cùng lúc: bỏ "mỗi tay một nốt" và bỏ luật ngón
 * dính theo cho tay đó. Tay còn lại vẫn giữ luật cũ.
 */
export interface ZonePressParams {
  /** Phải vào sâu hơn vạch bao nhiêu (theo chiều cao khung) mới tính là nhấn. */
  enterMargin: number;
  /** Phải nhấc lên quá vạch bao nhiêu mới nhả (vùng đệm chống bật tắt liên tục khi ngón đứng sát vạch). */
  exitMargin: number;
  /** Phải lên cao hơn vạch bao nhiêu mới được tính là sẵn sàng cho lần nhấn sau. */
  armMargin: number;
  /** Xuống quá mức này (dưới cạnh dưới khung) thì nhả. */
  bottomLimit: number;
  /** Số khung liên tiếp thấy phím mới trước khi đổi phím khi trượt ngang. */
  switchFrames: number;
  /** Giây: đã nhấn thì giữ ít nhất bấy nhiêu trước khi cho nhả vì nhấc lên quá vạch. */
  minPressSec: number;
  /** Giây: sau khi nhả, cùng ngón phải chờ bấy nhiêu mới nhấn lại. */
  minReleaseSec: number;
  /**
   * NGÓN DÍNH THEO (khách báo 2026-09-29: "hạ 1 ngón là các ngón khác cũng dính theo"). Gân gấp ngón giữa, áp út và út
   * dùng chung nên hạ một ngón thì ngón bên cạnh cũng đi xuống một đoạn, qua vạch là kêu thêm nốt. Một ngón của MỘT tay
   * chỉ được nhấn khi không có ngón nào khác của cùng tay đang xuống sâu hơn nó quá `leadGap` (theo chiều cao khung).
   * Ngón bị chặn mất lượt sẵn sàng, phải nhấc lên quá vạch mới nhấn được.
   * Hạ cả bàn tay (hợp âm) thì các đầu ngón xuống gần bằng nhau nên vẫn nhấn cùng lúc được.
   */
  leadGap: number;
  /**
   * Giây: ngón đã nhấn trong bấy nhiêu giây gần đây vẫn được tính là "ngón dẫn" để chặn ngón dính theo. Ngón nhấn lâu
   * hơn thì bỏ qua, để chơi liền tiếng (ngón trước còn giữ, ngón sau hạ xuống) không bị chặn nhầm.
   */
  leadWindowSec: number;
  /** Ngón được miễn luật ngón dính theo (ngón cái: đầu ngón luôn cao hơn các ngón khác nên không bao giờ là ngón dẫn). */
  leadExempt: ReadonlySet<Finger>;
  /**
   * CHỌN LÀN THEO TRUNG VỊ (khách báo 2026-10-22: "bàn phím nhạy quá em bấm hắn cứ lung tung"). Phím/làn được chọn lúc
   * nhấn trước đây lấy theo toạ độ ngang của ĐÚNG khung hình đầu ngón vượt vạch; MediaPipe rung vài phần trăm khung mỗi
   * khung hình, còn làn "chỉ nốt trong bài" của bài 14 cao độ chỉ rộng 6% khung, nên hay rơi sang làn bên cạnh. Nay lấy
   * trung vị toạ độ ngang của `xWindow` khung gần nhất của ngón đó (5 khung ở 20 khung hình/giây = 0,25 giây, ngắn hơn
   * thời gian dời ngón sang phím khác). 1 = tắt (dùng khung hiện tại).
   */
  xWindow: number;
}

/**
 * Chọn bằng phép đo `tools/camera-eval/air-jitter-test.js` trên 3 bản ghi PianoVAM (25 giây mỗi bản, cả 5 ngón, camera
 * giả, 2026-09-20). So với ngưỡng cũ (vào 0,04 / ra 0,02, không có thời gian tối thiểu): số nốt nhận ra 70 -> 62 (giữ
 * 89%), nốt rất ngắn dưới 0,15 giây 6 -> 3, lần nhấn lặp trong 0,3 giây 4 -> 1.
 * `armMargin` phải NHỎ: thử 0,04 và 0,015 thì có bản ghi rơi từ 17 nốt xuống 0-4 nốt (ngón không lên cao hơn vạch bấy
 * nhiêu nên không bao giờ sẵn sàng lại), còn 0,005 vẫn giữ 16/17 nốt mà không thêm nốt rung.
 */
export const DEFAULT_ZONE_PRESS: ZonePressParams = {
  enterMargin: 0.05,
  exitMargin: 0.035,
  armMargin: 0.005,
  bottomLimit: 1.1,
  switchFrames: 3,
  minPressSec: 0.1,
  minReleaseSec: 0.1,
  // Hai giá trị khởi điểm: chưa có bản ghi webcam trước mặt có nhãn "ngón nào cố ý nhấn" để chọn bằng phép đo.
  // Đã kiểm tra lại trên 3 bản ghi PianoVAM để chắc không làm mất nốt thật (xem tools/camera-eval/zone-replay.test.ts).
  leadGap: 0.08,
  leadWindowSec: 0.3,
  leadExempt: new Set<Finger>([1]),
  xWindow: 5,
};

/** Độ lệch cộng vào toạ độ dọc của từng ngón (theo chiều cao khung), theo tay. Dương = coi ngón như xuống sâu hơn. */
export type FingerOffsets = Readonly<Partial<Record<Hand, Readonly<Partial<Record<Finger, number>>>>>>;

/** Giới hạn độ lệch ngón cái lưu được (theo chiều cao khung): âm là vô lý (ngón cái không dài hơn ngón trỏ). */
export const THUMB_OFFSET_MAX = 0.4;

/**
 * Tính độ lệch ngón cái từ các mẫu toạ độ dọc (mặt phẳng khung vàng) thu trong lúc người dùng xòe bàn tay đặt cả 5 đầu
 * ngón ngang vạch. Mốc = trung bình của trung vị ngón trỏ và ngón giữa; độ lệch = mốc trừ trung vị ngón cái (ngón cái
 * nằm cao hơn thì y nhỏ hơn, độ lệch dương). Thiếu mẫu (dưới `minSamples` cho ngón cái hoặc cho cả trỏ lẫn giữa) thì
 * trả về null. Kết quả kẹp trong [0, THUMB_OFFSET_MAX].
 */
export function thumbOffsetFromSamples(samples: ReadonlyMap<Finger, readonly number[]>, minSamples = 15): number | null {
  const thumb = samples.get(1) ?? [];
  const refs = [samples.get(2) ?? [], samples.get(3) ?? []].filter((s) => s.length >= minSamples);
  if (thumb.length < minSamples || refs.length === 0) return null;
  const ref = refs.reduce((acc, s) => acc + median(s), 0) / refs.length;
  const offset = ref - median(thumb);
  return Math.min(THUMB_OFFSET_MAX, Math.max(0, offset));
}

/** Trung vị của mảng số (không đổi mảng gốc). */
function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export interface ZonePressEvent {
  type: "press" | "release";
  hand: Hand;
  finger: Finger;
  midi: number;
}

/**
 * Trạng thái từng ngón sau mỗi khung, dùng để vẽ:
 * - pressed: đang nhấn `midi`;
 * - armed: ở phía trên vạch (hoặc quanh vạch), đưa xuống là nhấn;
 * - blocked: nằm trong khung nhưng chưa từng ở trên vạch, phải nhấc lên quá vạch;
 * - idle: ngoài khung, hoặc ngón không được chọn để nhấn.
 */
export type ZoneFingerPhase = "pressed" | "armed" | "blocked" | "idle";

export interface ZoneFingerState {
  hand: Hand;
  finger: Finger;
  phase: ZoneFingerPhase;
  /** Chỉ có khi phase = "pressed". */
  midi: number | null;
}

/** Phím sẽ được nhấn theo vị trí ngang (ưu tiên phím đen), null nếu ngoài dải phím. Dùng chung cho gợi ý và nhấn. */
export function keyUnderX(layout: KeyboardLayout, x: number): number | null {
  if (!Number.isFinite(x)) return null;
  return hitTestKey(layout, x, 0);
}

interface PressedState {
  hand: Hand;
  finger: Finger;
  midi: number;
  candidate: number | null;
  count: number;
  /** Thời điểm bắt đầu nhấn phím hiện tại (giây). */
  since: number;
}

export interface ZonePressUpdateOptions {
  /** Thời điểm khung hình, giây (dùng cho thời gian giữ / chờ tối thiểu). */
  time: number;
  /** Ngón được phép nhấn. Không truyền = mọi ngón. Người mới có thể chọn ít ngón cho đỡ loạn. */
  fingers?: ReadonlySet<Finger>;
  /**
   * MỖI TAY MỘT NỐT (khách báo 2026-10-22: "hạ tay từ trên xuống kiểu nó sẽ bị cấn nhiều ngón mà không cần thiết").
   * Luật ngón dính theo (`leadGap`) chỉ chặn ngón nông hơn ngón dẫn quá 0,08; hạ cả bàn tay thì các đầu ngón xuống gần
   * bằng nhau nên vẫn ra 3-5 nốt. Bật tùy chọn này thì mỗi lần hạ tay chỉ NGÓN SÂU NHẤT của tay đó được nhấn; các ngón
   * còn lại bị chặn chừng nào tay đó còn giữ một phím, và phải nhấc lên quá vạch mới nhấn được. Muốn nốt kế tiếp thì
   * nhấc tay rồi hạ lại (không chơi liền tiếng được). Hợp âm tay trái đã có "hợp âm một chạm" ở chế độ Chờ nốt.
   * Mặc định bật trong giao diện; tắt để hạ cả bàn tay ra hợp âm.
   */
  singlePerHand?: boolean;
  /**
   * Tay đang được bài yêu cầu bấm hợp âm (từ 2 nốt cùng lúc): bỏ "mỗi tay một nốt" và luật ngón dính theo cho tay
   * này, để hạ cả bàn tay ra đủ nốt. Hook tính từ phím gợi ý (`pianoStore.guide`) mỗi khung hình.
   */
  chordHands?: ReadonlySet<Hand>;
  /** Độ lệch dọc từng ngón theo tay (ngón cái đo bằng bước hiệu chỉnh). */
  fingerOffsets?: FingerOffsets;
}

export class ZonePressDetector {
  private pressed = new Map<string, PressedState>();
  /** Ngón đã được thấy ở phía trên vạch và chưa dùng lượt nhấn đó. */
  private armed = new Set<string>();
  /** Thời điểm nhả gần nhất của từng ngón (giây). */
  private releasedAt = new Map<string, number>();
  private phases = new Map<string, ZoneFingerState>();
  /** Toạ độ ngang `xWindow` khung gần nhất của từng ngón (chọn làn theo trung vị). */
  private xHistory = new Map<string, number[]>();

  constructor(private params: ZonePressParams = DEFAULT_ZONE_PRESS) {}

  /** @param tips đầu ngón của các tay đang thấy, toạ độ `plane` theo khung vàng. */
  update(tips: readonly FingertipOnKeyboard[], layout: KeyboardLayout, opts: ZonePressUpdateOptions): ZonePressEvent[] {
    const p = this.params;
    const t = opts.time;
    const events: ZonePressEvent[] = [];
    const seen = new Set<string>();
    this.phases = new Map();
    // Ngón dẫn của từng tay trong khung này: ngón vừa nhấn gần đây, hoặc ngón sẵn sàng đang xuống quá ngưỡng nhấn.
    const leadDepth = new Map<Hand, number>();
    const offsetOf = (tip: FingertipOnKeyboard) => opts.fingerOffsets?.[tip.hand]?.[tip.finger] ?? 0;
    const chordHand = (hand: Hand) => opts.chordHands?.has(hand) === true;
    for (const tip of tips) {
      const id = `${tip.hand}:${tip.finger}`;
      const y = tip.plane.y + offsetOf(tip);
      if (!Number.isFinite(y) || y > p.bottomLimit || (opts.fingers && !opts.fingers.has(tip.finger))) continue;
      const st = this.pressed.get(id);
      const lead = st ? t - st.since <= p.leadWindowSec : this.armed.has(id) && y >= p.enterMargin;
      if (lead) leadDepth.set(tip.hand, Math.max(leadDepth.get(tip.hand) ?? -Infinity, y));
    }
    // Mỗi tay một nốt: tay đang giữ phím thì các ngón khác của tay đó không được nhấn. Xét ngón sâu nhất trước để
    // trong cùng một khung hình, ngón xuống sâu nhất là ngón được nhấn.
    const single = opts.singlePerHand === true;
    const handHolding = new Set<Hand>();
    if (single) for (const st of this.pressed.values()) handHolding.add(st.hand);
    const ordered = single ? [...tips].sort((a, b) => b.plane.y + offsetOf(b) - (a.plane.y + offsetOf(a))) : tips;
    for (const tip of ordered) {
      const id = `${tip.hand}:${tip.finger}`;
      const x = tip.plane.x;
      const y = tip.plane.y + offsetOf(tip);
      // Toạ độ ngang dùng để CHỌN LÀN LÚC NHẤN: trung vị của vài khung gần nhất (chống rung ngang). Trượt ngang khi đang
      // giữ phím vẫn theo khung hiện tại vì đã có `switchFrames` chống rung.
      let pressX = x;
      if (p.xWindow > 1 && Number.isFinite(x)) {
        const hist = this.xHistory.get(id) ?? [];
        hist.push(x);
        while (hist.length > p.xWindow) hist.shift();
        this.xHistory.set(id, hist);
        pressX = median(hist);
      }
      const setPhase = (phase: ZoneFingerPhase, midi: number | null = null) =>
        this.phases.set(id, { hand: tip.hand, finger: tip.finger, phase, midi });

      // Ngón không được chọn: nhả nếu đang nhấn, rồi coi như không có mặt (không giữ trạng thái sẵn sàng).
      if (opts.fingers && !opts.fingers.has(tip.finger)) {
        this.releaseFinger(id, events, t);
        this.armed.delete(id);
        setPhase("idle");
        continue;
      }
      seen.add(id);

      if (!Number.isFinite(y)) {
        this.releaseFinger(id, events, t);
        this.armed.delete(id);
        setPhase("idle");
        continue;
      }

      const state = this.pressed.get(id);
      if (state) {
        // Nhấc lên quá vạch chỉ được nhả sau khi đã nhấn đủ `minPressSec`: chặn rung làm nốt tắt ngay khi vừa kêu.
        const tooSoon = t - state.since < p.minPressSec;
        const lifted = y < -p.exitMargin && !tooSoon;
        const held = !lifted && y <= p.bottomLimit ? keyUnderX(layout, x) : null;
        if (held !== null) {
          if (held === state.midi) {
            state.candidate = null;
            state.count = 0;
          } else {
            if (state.candidate === held) state.count++;
            else {
              state.candidate = held;
              state.count = 1;
            }
            if (state.count >= p.switchFrames) {
              events.push({ type: "release", hand: state.hand, finger: state.finger, midi: state.midi });
              events.push({ type: "press", hand: state.hand, finger: state.finger, midi: held });
              this.pressed.set(id, { hand: state.hand, finger: state.finger, midi: held, candidate: null, count: 0, since: t });
            }
          }
          setPhase("pressed", this.pressed.get(id)!.midi);
          continue;
        }
        // Nhả rồi xét tiếp như ngón chưa nhấn: nhấc lên quá vạch thì sẵn sàng lại, các cách khác thì không.
        this.releaseFinger(id, events, t);
      }

      if (y < -p.armMargin) {
        this.armed.add(id);
        setPhase("armed");
      } else if (y > p.bottomLimit) {
        this.armed.delete(id);
        setPhase("idle");
      } else if (y < p.enterMargin) {
        // Dải quanh vạch: chưa đủ sâu để nhấn, cũng chưa đủ cao để sẵn sàng lại -> giữ nguyên.
        setPhase(this.armed.has(id) ? "armed" : "blocked");
      } else if (this.armed.has(id)) {
        const midi = keyUnderX(layout, pressX);
        const cooled = t - (this.releasedAt.get(id) ?? -Infinity) >= p.minReleaseSec;
        if (midi === null) {
          // Xuống ngoài dải phím (hai bên): mất lượt sẵn sàng như cũ.
          this.armed.delete(id);
          setPhase("idle");
        } else if (!p.leadExempt.has(tip.finger) && !chordHand(tip.hand) && (leadDepth.get(tip.hand) ?? y) - y > p.leadGap) {
          // Ngón dính theo ngón khác của cùng tay: không nhấn, phải nhấc lên quá vạch mới được nhấn lần sau.
          // Ngón cái được miễn (luôn nông hơn), tay đang bấm hợp âm cũng được miễn.
          this.armed.delete(id);
          setPhase("blocked");
        } else if (single && !chordHand(tip.hand) && handHolding.has(tip.hand)) {
          // Mỗi tay một nốt: tay này đã có ngón đang giữ phím (hoặc vừa nhấn trong khung này) -> ngón này bị chặn.
          this.armed.delete(id);
          setPhase("blocked");
        } else if (!cooled) {
          setPhase("armed"); // vẫn sẵn sàng, chỉ là chưa hết thời gian chờ giữa hai lần nhấn
        } else {
          this.armed.delete(id);
          this.pressed.set(id, { hand: tip.hand, finger: tip.finger, midi, candidate: null, count: 0, since: t });
          events.push({ type: "press", hand: tip.hand, finger: tip.finger, midi });
          setPhase("pressed", midi);
          handHolding.add(tip.hand);
        }
      } else {
        // Vào khung mà không đi qua vạch (có sẵn trong khung, từ dưới lên, từ hai bên): không nhấn.
        setPhase(keyUnderX(layout, x) === null ? "idle" : "blocked");
      }
    }
    // Ngón không còn trong danh sách (mất tay, ra khỏi khung hình) → nhả, và phải thấy lại ở trên vạch mới nhấn được.
    for (const id of [...this.pressed.keys()]) if (!seen.has(id)) this.releaseFinger(id, events, t);
    for (const id of [...this.armed]) if (!seen.has(id)) this.armed.delete(id);
    for (const id of [...this.xHistory.keys()]) if (!seen.has(id)) this.xHistory.delete(id);
    return events;
  }

  /** Trạng thái từng ngón sau lần `update` gần nhất (khóa `tay:ngón`). */
  fingerStates(): ReadonlyMap<string, ZoneFingerState> {
    return this.phases;
  }

  /** Nhả mọi phím đang nhấn (đổi chế độ, tắt camera). */
  releaseAll(): ZonePressEvent[] {
    const events = [...this.pressed.values()].map((s) => ({ type: "release" as const, hand: s.hand, finger: s.finger, midi: s.midi }));
    this.pressed.clear();
    this.armed.clear();
    this.releasedAt.clear();
    this.xHistory.clear();
    this.phases = new Map();
    return events;
  }

  private releaseFinger(id: string, events: ZonePressEvent[], t: number) {
    const state = this.pressed.get(id);
    if (!state) return;
    this.pressed.delete(id);
    this.releasedAt.set(id, t);
    events.push({ type: "release", hand: state.hand, finger: state.finger, midi: state.midi });
  }
}

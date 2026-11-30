"use client";

import { Camera, Circle, CircleCheck, Crosshair, Hand, Mic, Piano } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useExternalInputs } from "@/hooks/useExternalInputs";
import { DEFAULT_AIR_CORNERS, useHandTracking, type CameraMode, type FingerAttribution } from "@/hooks/useHandTracking";
import { hitFrame, isAxisAligned, moveFrame, moveLine, type FrameGrab } from "@/lib/hand/airFrame";
import { buildAirLayout, hasBlackKeys, type AirKeySet } from "@/lib/hand/airLayout";
import type { FingertipOnKeyboard, TrackedHand } from "@/lib/hand/fingerKeyMapper";
import type { Finger, Hand as HandSide } from "@/lib/song/types";
import type { Point2 } from "@/lib/hand/homography";
import { DEFAULT_ONE_EURO } from "@/lib/hand/oneEuroFilter";
import { PostureMonitor, summarizePosture, type PostureIssue } from "@/lib/hand/posture";
import { thumbOffsetFromSamples, type FingerOffsets } from "@/lib/hand/zonePress";
import { formatNoteLabel, letterName, type KeyboardLayout } from "@/lib/music/notes";
import { connectedMidiCount } from "@/lib/state/inputSourceStore";

const MODES: { id: CameraMode; title: string; need: string; desc: string }[] = [
  { id: "air", title: "Trên không", need: "Không cần đàn", desc: "Không cần đàn. Đưa đầu ngón từ trên xuống qua vạch nhấn để nhấn phím." },
  {
    id: "attribute",
    title: "Đàn thật",
    need: "Cần đàn MIDI hoặc micro",
    desc: "Cần đàn piano thật (đàn điện nối MIDI hoặc đàn nghe qua micro). Camera chỉ nhận ngón bấm, không tự phát tiếng.",
  },
];

/**
 * Ngón được phép nhấn ở chế độ "Trên không". Khách báo 2026-09-19: hạ cả bàn tay qua vạch thì năm đầu ngón cùng cắt
 * vạch nên ra một chùm nốt, nghe như "loạn". Mặc định hai ngón trỏ + giữa của mỗi tay; đổi được ngay dưới video.
 * Số ngón là lựa chọn khởi điểm, chưa đo với người dùng thật.
 */
const FINGER_SETS: { id: string; label: string; fingers: Finger[] | null }[] = [
  { id: "index", label: "Chỉ ngón trỏ", fingers: [2] },
  { id: "index-middle", label: "Trỏ và giữa", fingers: [2, 3] },
  { id: "all", label: "Cả 5 ngón", fingers: null },
];
const FINGER_SET_KEY = "pianoai.camera.fingers";

/**
 * Phím trong khung vàng ở chế độ Trên không (lib/hand/airLayout.ts). Khách báo 2026-09-29 "dễ nhầm phím đen": trên
 * không chỉ xét vị trí ngang, phím đen chiếm 41% bề ngang bàn phím và Sol, La chỉ còn 52% bề ngang của chúng.
 * MẶC ĐỊNH "Phím trắng" từ 2026-11-22 (khách: "để hết cả bàn phím lên như bình thường, 3 nốt cần bấm thì in đậm, phím
 * nhỏ vừa ngón tay"): có bài thì chỉ lấy các quãng tám chứa nốt bài; phím cần bấm vẽ đậm trên video.
 */
const KEY_SETS: { id: AirKeySet; label: string; hint: string }[] = [
  { id: "white", label: "Phím trắng", hint: "Phím trắng như đàn thật, phím cần bấm tô đậm. Có bài thì chỉ hiện các quãng tám của bài." },
  { id: "song", label: "Chỉ nốt trong bài", hint: "Mỗi làn là một nốt của bài, rộng bằng nhau. Làn tô tối là nốt thăng." },
  { id: "full", label: "Đủ phím đen", hint: "Như bàn phím thật. Phím đen chiếm gần nửa bề ngang nên dễ nhấn nhầm." },
];
const KEY_SET_KEY = "pianoai.camera.keys";

function loadKeySet(hasSong: boolean): AirKeySet {
  try {
    const saved = localStorage.getItem(KEY_SET_KEY);
    if (saved === "white" || saved === "full" || (saved === "song" && hasSong)) return saved;
  } catch {
    /* localStorage có thể bị chặn */
  }
  return "white";
}

/**
 * Độ lệch ngón cái theo tay (lib/hand/zonePress.ts: ngón cái ngắn hơn nên tới vạch chậm hơn). Đo bằng nút "Hiệu chỉnh
 * ngón cái": người dùng xòe bàn tay đặt cả 5 đầu ngón ngang vạch trong `THUMB_CAL_MS`. Lưu trên máy.
 */
const THUMB_OFFSET_KEY = "pianoai.camera.thumbOffset";
const THUMB_CAL_MS = 2000;
type ThumbOffsets = Partial<Record<HandSide, number>>;
function loadThumbOffsets(): ThumbOffsets {
  try {
    const raw = localStorage.getItem(THUMB_OFFSET_KEY);
    const v = raw ? (JSON.parse(raw) as ThumbOffsets) : {};
    const out: ThumbOffsets = {};
    for (const hand of ["left", "right"] as const) {
      const n = v?.[hand];
      if (typeof n === "number" && Number.isFinite(n) && n >= 0) out[hand] = n;
    }
    return out;
  } catch {
    return {};
  }
}
function toFingerOffsets(t: ThumbOffsets): FingerOffsets | undefined {
  const out: Partial<Record<HandSide, { 1: number }>> = {};
  if (t.left !== undefined) out.left = { 1: t.left };
  if (t.right !== undefined) out.right = { 1: t.right };
  return Object.keys(out).length ? out : undefined;
}

/** Đã từng kéo khung vàng chưa: chưa thì hiện lời nhắc "kéo vạch cho vừa tầm tay" trên video. */
const FRAME_DRAGGED_KEY = "pianoai.camera.frameDragged";
function loadFrameDragged(): boolean {
  try {
    return localStorage.getItem(FRAME_DRAGGED_KEY) === "1";
  } catch {
    return false;
  }
}

const CORNER_HINTS = ["góc TRÁI phía trong (xa bạn)", "góc PHẢI phía trong", "góc PHẢI phía ngoài (gần bạn)", "góc TRÁI phía ngoài"];

const storageKey = (mode: CameraMode) => `pianoai.camera.corners.${mode}`;

/**
 * Mặc định CẢ 5 NGÓN (khách chốt 2026-09-20: "chế độ trên không nên mặc định đủ hết các ngón"; trước đó chỉ trỏ và
 * giữa nên khách tưởng mỗi bàn tay chỉ chơi được 2 ngón). Đo lại bằng `tools/camera-eval/air-jitter-test.js` sau khi
 * đổi: xem docs/19.09.26.md mục 13.
 */
const DEFAULT_FINGER_SET = "all";

/** Lựa chọn ngón đã lưu trên máy người dùng (component này chỉ dựng ở trình duyệt, giống `loadCorners`). */
function loadFingerSet(): string {
  try {
    const saved = localStorage.getItem(FINGER_SET_KEY);
    if (saved && FINGER_SETS.some((f) => f.id === saved)) return saved;
  } catch {
    /* localStorage có thể bị chặn */
  }
  return DEFAULT_FINGER_SET;
}

/**
 * MỖI TAY MỘT NỐT (khách báo 2026-10-22: hạ tay từ trên xuống bị "cấn" nhiều ngón). Mặc định bật: mỗi lần hạ tay chỉ ngón
 * sâu nhất nhấn, muốn nốt sau thì nhấc tay rồi hạ lại. Tắt để hạ cả bàn tay ra hợp âm. Lưu trên máy người dùng.
 */
const SINGLE_PRESS_KEY = "pianoai.camera.singlePress";
function loadSinglePress(): boolean {
  try {
    return localStorage.getItem(SINGLE_PRESS_KEY) !== "0";
  } catch {
    return true;
  }
}

function loadCorners(mode: CameraMode): Point2[] | null {
  try {
    const raw = localStorage.getItem(storageKey(mode));
    const parsed = raw ? (JSON.parse(raw) as Point2[]) : null;
    return parsed && parsed.length === 4 ? parsed : null;
  } catch {
    return null;
  }
}

interface CameraPanelProps {
  layout: KeyboardLayout;
  onAttribution?: (a: FingerAttribution) => void;
  /** Chế độ lúc mở (mặc định "Trên không"). */
  initialMode?: CameraMode;
  /** Bố cục gọn để đặt cạnh vùng nốt rơi (trang Học bài): nút chọn chế độ chỉ có tên. */
  compact?: boolean;
  /**
   * Chế độ được phép. Đàn tranh / đàn nguyệt chỉ có "Trên không": chế độ "Đàn thật" cần hiệu chỉnh 4 góc theo BÀN PHÍM
   * piano thật và gán ngón theo phím, chưa làm và chưa đo cho dây đàn dân tộc.
   */
  allowedModes?: readonly CameraMode[];
  /** Tên nhạc cụ khi không phải piano (hiện trong hướng dẫn: "dây" thay vì "phím"). */
  instrumentName?: string;
  /**
   * Các cao độ của bài / đoạn đang học (trang Học bài, Học cơ bản). Có thì chế độ Trên không mặc định chỉ đặt các nốt này
   * vào khung vàng, mỗi nốt một làn rộng.
   */
  songMidis?: readonly number[];
}

export function CameraPanel({
  layout,
  onAttribution,
  initialMode = "air",
  compact = false,
  allowedModes,
  instrumentName,
  songMidis,
}: CameraPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [modeSetting, setMode] = useState<CameraMode>(initialMode);
  const modes = allowedModes && allowedModes.length > 0 ? MODES.filter((m) => allowedModes.includes(m.id)) : MODES;
  // Đổi sang nhạc cụ không có chế độ đang chọn (ví dụ đang "Đàn thật" rồi chọn đàn tranh) thì dùng chế độ được phép đầu tiên.
  const mode: CameraMode = modes.some((m) => m.id === modeSetting) ? modeSetting : modes[0].id;
  const [corners, setCorners] = useState<Point2[] | null>(() => loadCorners(initialMode));
  const [calibrating, setCalibrating] = useState<Point2[] | null>(null);
  const [swapHands, setSwapHands] = useState(false);
  const [lastAttr, setLastAttr] = useState<FingerAttribution | null>(null);
  const [postureOn, setPostureOn] = useState(true);
  const [fingerSet, setFingerSet] = useState(loadFingerSet);
  const [singlePress, setSinglePress] = useState(loadSinglePress);
  const changeSinglePress = (on: boolean) => {
    setSinglePress(on);
    try {
      localStorage.setItem(SINGLE_PRESS_KEY, on ? "1" : "0");
    } catch {
      /* localStorage có thể bị chặn */
    }
  };
  const [thumbOffsets, setThumbOffsets] = useState<ThumbOffsets>(loadThumbOffsets);
  const fingerOffsets = useMemo(() => toFingerOffsets(thumbOffsets), [thumbOffsets]);
  /** Đang hiệu chỉnh ngón cái: mốc bắt đầu (ms) và tiến độ 0..1 để vẽ; mẫu thu trong ref. */
  const [thumbCal, setThumbCal] = useState<{ startedAt: number; progress: number } | null>(null);
  const thumbCalRef = useRef<{ startedAt: number; samples: Map<HandSide, Map<Finger, number[]>>; lastUi: number } | null>(null);
  const [thumbCalResult, setThumbCalResult] = useState<string | null>(null);
  const [frameDragged, setFrameDragged] = useState(loadFrameDragged);
  const frameDrag = useRef<{ pointerId: number; grab: FrameGrab; start: Point2; corners: Point2[] } | null>(null);
  const hasSong = Boolean(songMidis && songMidis.length > 0);
  const [keySetSetting, setKeySet] = useState<AirKeySet>(() => loadKeySet(hasSong));
  const keySet: AirKeySet = keySetSetting === "song" && !hasSong ? "white" : keySetSetting;
  const pianoKeys = hasBlackKeys(layout);
  const airLayout = useMemo(() => buildAirLayout(layout, keySet, songMidis), [layout, keySet, songMidis]);
  const [issues, setIssues] = useState<PostureIssue[]>([]);
  const inputs = useExternalInputs();
  const midiCount = connectedMidiCount(inputs.midiDevices);
  const instrumentConnected = (midiCount ?? 0) > 0 || inputs.micOn;

  const pressFingers = useMemo(() => {
    const set = FINGER_SETS.find((f) => f.id === fingerSet) ?? FINGER_SETS[2];
    return set.fingers ? new Set<Finger>(set.fingers) : null;
  }, [fingerSet]);

  const changeKeySet = (id: AirKeySet) => {
    setKeySet(id);
    try {
      localStorage.setItem(KEY_SET_KEY, id);
    } catch {
      /* localStorage có thể bị chặn */
    }
  };

  const changeFingerSet = (id: string) => {
    setFingerSet(id);
    try {
      localStorage.setItem(FINGER_SET_KEY, id);
    } catch {
      /* localStorage có thể bị chặn */
    }
  };

  const postureRef = useRef<PostureMonitor | null>(null);
  const postureSigRef = useRef("");
  const postureLastUi = useRef(0);

  const onFrame = (hands: readonly TrackedHand[], aspect: number) => {
    // Chế độ trên không: ngón thường duỗi khi chơi → nhắc tư thế sai và che video (user báo 2026-09-14).
    if (!postureOn || mode === "air") {
      if (postureSigRef.current !== "") {
        postureSigRef.current = "";
        setIssues([]);
      }
      return;
    }
    postureRef.current ??= new PostureMonitor();
    const monitor = postureRef.current;
    const found = hands.flatMap((h) => monitor.update(h.hand, h.landmarks, aspect));
    const now = performance.now();
    if (now - postureLastUi.current < 500) return;
    postureLastUi.current = now;
    const sig = found.map((i) => `${i.hand}${i.finger}${i.kind}`).join(",");
    if (sig !== postureSigRef.current) {
      postureSigRef.current = sig;
      setIssues(found);
    }
  };

  const finishThumbCal = () => {
    const cal = thumbCalRef.current;
    thumbCalRef.current = null;
    setThumbCal(null);
    if (!cal) return;
    const next: ThumbOffsets = { ...thumbOffsets };
    const parts: string[] = [];
    for (const hand of ["left", "right"] as const) {
      const byFinger = cal.samples.get(hand);
      const offset = byFinger ? thumbOffsetFromSamples(byFinger) : null;
      if (offset === null) continue;
      next[hand] = offset;
      parts.push(`tay ${hand === "left" ? "trái" : "phải"} ${Math.round(offset * 100)}% chiều cao khung`);
    }
    if (parts.length === 0) {
      setThumbCalResult("Chưa đo được: camera cần thấy rõ ngón cái, ngón trỏ và ngón giữa trong 2 giây. Thử lại.");
      return;
    }
    setThumbOffsets(next);
    try {
      localStorage.setItem(THUMB_OFFSET_KEY, JSON.stringify(next));
    } catch {
      /* localStorage có thể bị chặn */
    }
    setThumbCalResult(`Đã đo ngón cái: ${parts.join(", ")}.`);
  };

  // Hook giữ hàm này qua ref mỗi lần render nên không cần memo hóa.
  const onPressTips = (tips: readonly FingertipOnKeyboard[]) => {
    const cal = thumbCalRef.current;
    if (!cal) return;
    const now = performance.now();
    for (const tip of tips) {
      if (!Number.isFinite(tip.plane.y)) continue;
      let byFinger = cal.samples.get(tip.hand);
      if (!byFinger) cal.samples.set(tip.hand, (byFinger = new Map()));
      const arr = byFinger.get(tip.finger) ?? [];
      arr.push(tip.plane.y);
      byFinger.set(tip.finger, arr);
    }
    if (now - cal.startedAt >= THUMB_CAL_MS) {
      finishThumbCal();
      return;
    }
    if (now - cal.lastUi > 150) {
      cal.lastUi = now;
      setThumbCal({ startedAt: cal.startedAt, progress: (now - cal.startedAt) / THUMB_CAL_MS });
    }
  };

  const startThumbCal = () => {
    const startedAt = performance.now();
    thumbCalRef.current = { startedAt, samples: new Map(), lastUi: startedAt };
    setThumbCalResult(null);
    setThumbCal({ startedAt, progress: 0 });
  };

  const { status, error, fps, delegate, handCount, lastPress, blockedFingers } = useHandTracking({
    enabled,
    videoRef,
    canvasRef,
    mode,
    // Trên không: phím trong khung vàng theo lựa chọn "Phím trên camera". Đàn thật: phải đúng bàn phím thật.
    layout: mode === "air" ? airLayout : layout,
    laneStyle: pianoKeys ? "piano" : "folk",
    corners: mode === "air" ? (corners ?? DEFAULT_AIR_CORNERS) : corners,
    mirrored: true,
    swapHands,
    filter: DEFAULT_ONE_EURO,
    pressFingers: pressFingers ?? undefined,
    singlePerHand: singlePress,
    fingerOffsets: mode === "air" ? fingerOffsets : undefined,
    onPressTips: mode === "air" ? onPressTips : undefined,
    onAttribution: (a) => {
      setLastAttr(a);
      onAttribution?.(a);
    },
    onFrame,
  });

  // Lưu khung theo chế độ; xóa (Đặt lại khung / Xóa hiệu chỉnh) thì phải gỡ khóa đã lưu, không thì tải lại trang khung
  // cũ quay về (lỗi có từ trước, lộ ra khi E2E air-frame-test.js kiểm "Đặt lại khung" rồi tải lại).
  useEffect(() => {
    try {
      if (corners) localStorage.setItem(storageKey(mode), JSON.stringify(corners));
      else localStorage.removeItem(storageKey(mode));
    } catch {
      /* localStorage có thể bị chặn - bỏ qua */
    }
  }, [corners, mode]);

  const toggleCamera = () => {
    setEnabled((v) => !v);
    postureRef.current?.reset();
    postureSigRef.current = "";
    setIssues([]);
  };

  const changeMode = (m: CameraMode) => {
    setMode(m);
    setCorners(loadCorners(m));
    setCalibrating(null);
  };

  const onVideoClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!calibrating) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
    const next = [...calibrating, p];
    if (next.length === 4) {
      setCorners(next);
      setCalibrating(null);
    } else {
      setCalibrating(next);
    }
  };

  // Kéo khung vàng (chỉ Trên không, khung chữ nhật thẳng): cầm vạch thì dời vạch, cầm trong khung thì dời cả khung.
  const airCorners = corners ?? DEFAULT_AIR_CORNERS;
  const frameDraggable = mode === "air" && enabled && !calibrating && isAxisAligned(airCorners);
  const pointerToFrame = (e: PointerEvent<HTMLDivElement>): Point2 => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
  };
  const onFramePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!frameDraggable || (e.pointerType === "mouse" && e.button !== 0)) return;
    const p = pointerToFrame(e);
    const grab = hitFrame(airCorners, p);
    if (!grab) return;
    frameDrag.current = { pointerId: e.pointerId, grab, start: p, corners: airCorners };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const onFramePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = frameDrag.current;
    if (!d) {
      if (frameDraggable) {
        const grab = hitFrame(airCorners, pointerToFrame(e));
        e.currentTarget.style.cursor = grab === "line" ? "ns-resize" : grab === "move" ? "move" : "";
      }
      return;
    }
    if (d.pointerId !== e.pointerId) return;
    const p = pointerToFrame(e);
    setCorners(d.grab === "line" ? moveLine(d.corners, p.y) : moveFrame(d.corners, p.x - d.start.x, p.y - d.start.y));
  };
  const onFramePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = frameDrag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    frameDrag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!frameDragged) {
      setFrameDragged(true);
      try {
        localStorage.setItem(FRAME_DRAGGED_KEY, "1");
      } catch {
        /* localStorage có thể bị chặn */
      }
    }
  };

  const running = enabled && status === "running" && !calibrating;
  const needsCalibration = mode === "attribute" && !corners;
  // Chế độ đàn thật chưa sẵn sàng: báo thẳng trên video, kể cả khi camera đã thấy tay.
  const attributeProblem =
    mode !== "attribute"
      ? null
      : !instrumentConnected
        ? "Chưa kết nối đàn thật. Chế độ này KHÔNG tự phát tiếng khi bạn cử động tay: nốt do đàn báo về. Làm theo các bước bên dưới."
        : needsCalibration
          ? "Chưa hiệu chỉnh 4 góc: bấm “Hiệu chỉnh 4 góc” rồi bấm lần lượt 4 góc bàn phím đàn thật trên hình."
          : null;

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold">
            <Camera className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
            Camera
          </span>
          {status === "running" && (
            <span className="text-[11px] font-medium tabular-nums text-ink-muted">
              {fps} khung hình/giây ({delegate === "GPU" ? "tăng tốc phần cứng" : "chạy bằng CPU"}) · {handCount} tay
            </span>
          )}
          {status === "starting" && <span className="text-xs text-ink-muted">Đang mở camera và tải bộ nhận diện tay…</span>}
        </div>
        <button
          onClick={toggleCamera}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
            enabled ? "bg-rose-400/90 text-stone-950 hover:bg-rose-300" : "bg-brand text-white hover:bg-brand-hover"
          }`}
        >
          {enabled ? "Tắt camera" : "Bật camera"}
        </button>
      </div>

      <div
        data-testid="camera-stage"
        className={`relative mx-auto aspect-video w-full overflow-hidden rounded-xl bg-black ${compact ? "" : "max-w-3xl"} ${
          calibrating ? "cursor-crosshair" : ""
        } ${frameDraggable ? "touch-none select-none" : ""}`}
        onClick={onVideoClick}
        onPointerDown={onFramePointerDown}
        onPointerMove={onFramePointerMove}
        onPointerUp={onFramePointerUp}
        onPointerCancel={onFramePointerUp}
      >
        {/* Video và overlay cùng lật gương để người dùng thấy như soi gương */}
        <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full -scale-x-100 object-cover" />
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-cover" />
        {!enabled && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/70">Camera đang tắt</div>}
        {running && (
          <div
            data-testid="camera-hand-status"
            className={`pointer-events-none absolute left-3 top-3 rounded-md px-2.5 py-1 text-xs font-semibold text-stone-950 ${
              handCount > 0 ? "bg-emerald-300/95" : "bg-amber-300/95"
            }`}
          >
            {handCount > 0 ? `Đã thấy ${handCount} bàn tay` : "Chưa thấy tay: đưa bàn tay vào khung hình"}
          </div>
        )}
        {running && mode === "air" && lastPress && (
          <div
            key={lastPress.time}
            data-testid="camera-last-press"
            className="pointer-events-none absolute right-3 top-3 rounded-md bg-brand px-2.5 py-1 text-xs font-semibold text-white"
          >
            Nhấn {formatNoteLabel(lastPress.midi, "both")} · tay {lastPress.hand === "left" ? "trái" : "phải"}, ngón {lastPress.finger}
          </div>
        )}
        {running && mode === "air" && !frameDragged && !thumbCal && (
          <div
            data-testid="camera-drag-hint"
            className="pointer-events-none absolute inset-x-2 mx-auto w-fit max-w-full rounded-md bg-amber-300/95 px-2.5 py-1 text-center text-[11px] font-semibold leading-tight text-stone-950"
            style={{ top: `calc(${airCorners[0].y * 100}% - 2.4rem)` }}
          >
            Kéo vạch vàng lên xuống cho vừa tầm tay (tì khuỷu tay lên bàn vẫn chơi được); kéo trong khung để dời cả khung
          </div>
        )}
        {thumbCal && (
          <div
            data-testid="camera-thumb-cal"
            className="pointer-events-none absolute inset-x-3 top-3 mx-auto flex w-fit max-w-full flex-col items-center gap-1.5 rounded-lg bg-black/80 px-4 py-2.5 text-center text-xs font-semibold text-white"
          >
            <span>Xòe bàn tay, đặt cả 5 đầu ngón ngang vạch vàng và giữ yên...</span>
            <span className="block h-1.5 w-40 overflow-hidden rounded-full bg-white/20">
              <span className="block h-full bg-mint transition-[width] duration-150" style={{ width: `${Math.round(thumbCal.progress * 100)}%` }} />
            </span>
          </div>
        )}
        {running && mode === "air" && blockedFingers > 0 && (
          <div
            data-testid="camera-blocked-hint"
            className="pointer-events-none absolute inset-x-2 bottom-2 mx-auto w-fit max-w-full rounded-md bg-black/70 px-2 py-1 text-center text-[11px] font-semibold leading-tight text-white"
          >
            Chấm xám chưa nhấn được: nhấc lên trên vạch rồi hạ xuống
          </div>
        )}
        {enabled && !calibrating && attributeProblem && (
          <div
            data-testid="camera-attribute-problem"
            className="absolute inset-x-3 bottom-3 mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-2 rounded-lg bg-black/80 px-3 py-2 text-center text-xs font-semibold text-white"
          >
            <span>{attributeProblem}</span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                changeMode("air");
              }}
              className="rounded-md bg-white px-2 py-0.5 text-stone-950 hover:bg-white/90"
            >
              Không có đàn: dùng Trên không
            </button>
          </div>
        )}
        {calibrating && (
          <>
            {calibrating.map((p, i) => (
              <span
                key={i}
                className="pointer-events-none absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-mint text-xs font-bold text-stone-950"
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              >
                {i + 1}
              </span>
            ))}
            <div className="pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit rounded-md bg-black/70 px-3 py-1.5 text-xs font-medium text-white">
              Bấm vào {CORNER_HINTS[calibrating.length]} của bàn phím (từ {letterName(layout.lowMidi)} đến {letterName(layout.highMidi)})
            </div>
          </>
        )}
        {issues.length > 0 && !attributeProblem && (
          <div data-testid="camera-posture" className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-col gap-1">
            {summarizePosture(issues).map((i) => (
              <span
                key={i.hand}
                className="w-fit max-w-full rounded-md bg-amber-300/90 px-2 py-0.5 text-[11px] font-semibold leading-tight text-stone-950"
              >
                <Hand className="mr-1 inline-block size-3 align-[-0.15em]" aria-hidden />
                {i.message}
              </span>
            ))}
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-6 text-center text-sm text-rose-300">
            Lỗi camera: {error}
          </div>
        )}
      </div>

      {modes.length > 1 ? (
        <div className={`grid gap-2 ${compact ? "grid-cols-2" : "sm:grid-cols-2"}`}>
          {modes.map((m) => (
            <button
              key={m.id}
              onClick={() => changeMode(m.id)}
              aria-pressed={mode === m.id}
              className={`rounded-xl border text-left transition ${compact ? "px-3 py-2" : "p-3"} ${
                mode === m.id ? "border-brand/50 bg-brand/10" : "border-line hover:border-line-strong"
              }`}
            >
              <p className="text-sm font-semibold">{m.title}</p>
              {/* Yêu cầu luôn hiện, kể cả bố cục gọn: khách bấm "Đàn thật" mà không biết là cần đàn thật (19.09.26). */}
              <p className={`text-[11px] font-semibold ${m.id === "attribute" ? "text-amber-700" : "text-emerald-700"}`}>{m.need}</p>
              {!compact && <p className="mt-1 text-xs leading-snug text-ink-muted">{m.desc}</p>}
            </button>
          ))}
        </div>
      ) : (
        <p data-testid="camera-single-mode" className="rounded-full border border-line px-3 py-2 text-xs text-ink-muted">
          <span className="font-semibold text-ink">Chế độ Trên không</span>
          {instrumentName ? ` cho ${instrumentName.toLowerCase()}` : ""}: mỗi cột trong khung vàng là một dây, xếp giống dải dây
          dưới nốt rơi. Chế độ Đàn thật hiện chỉ có cho piano. Camera cho nhạc cụ này chỉ để làm quen, chưa đo độ chính xác.
        </p>
      )}

      {mode === "air" && pianoKeys && (
        <div data-testid="camera-key-set" className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-ink">Phím trên camera</span>
          {KEY_SETS.filter((k) => k.id !== "song" || hasSong).map((k) => (
            <button
              key={k.id}
              onClick={() => changeKeySet(k.id)}
              aria-pressed={keySet === k.id}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                keySet === k.id ? "bg-brand text-white" : "border border-line hover:bg-surface-2"
              }`}
            >
              {k.label}
            </button>
          ))}
          <span className="text-ink-muted">{KEY_SETS.find((k) => k.id === keySet)?.hint}</span>
        </div>
      )}

      {mode === "air" && (
        <div data-testid="camera-finger-set" className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-ink">Ngón dùng để nhấn</span>
          {FINGER_SETS.map((f) => (
            <button
              key={f.id}
              onClick={() => changeFingerSet(f.id)}
              aria-pressed={fingerSet === f.id}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                fingerSet === f.id ? "bg-brand text-white" : "border border-line hover:bg-surface-2"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {mode === "air" && (
        <div data-testid="camera-single-press" className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-ink">Mỗi lần hạ tay</span>
          {(
            [
              [true, "Một nốt"],
              [false, "Nhiều nốt (hợp âm)"],
            ] as const
          ).map(([on, label]) => (
            <button
              key={label}
              onClick={() => changeSinglePress(on)}
              aria-pressed={singlePress === on}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                singlePress === on ? "bg-brand text-white" : "border border-line hover:bg-surface-2"
              }`}
            >
              {label}
            </button>
          ))}
          <span className="text-ink-muted">
            {singlePress
              ? "Chỉ ngón xuống sâu nhất kêu, các ngón khác không bị cấn theo. Bài đang cần hợp âm thì tay đó tự được bấm nhiều ngón."
              : "Hạ cả bàn tay thì mọi ngón được chọn đều nhấn cùng lúc."}
          </span>
        </div>
      )}

      {mode === "air" && (
        <div data-testid="camera-thumb" className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-ink">Ngón cái</span>
          <button
            onClick={startThumbCal}
            disabled={!running || thumbCal !== null}
            className="rounded-lg border border-line px-2.5 py-1 font-semibold transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {thumbCal ? "Đang đo..." : "Hiệu chỉnh ngón cái (2 giây)"}
          </button>
          {thumbOffsets.left !== undefined || thumbOffsets.right !== undefined ? (
            <>
              <span className="text-ink-muted" data-testid="camera-thumb-offsets">
                Đã bù ngón cái:{" "}
                {(["left", "right"] as const)
                  .filter((h) => thumbOffsets[h] !== undefined)
                  .map((h) => `tay ${h === "left" ? "trái" : "phải"} ${Math.round((thumbOffsets[h] ?? 0) * 100)}%`)
                  .join(", ")}
                .
              </span>
              <button
                onClick={() => {
                  setThumbOffsets({});
                  setThumbCalResult(null);
                  try {
                    localStorage.removeItem(THUMB_OFFSET_KEY);
                  } catch {
                    /* bỏ qua */
                  }
                }}
                className="rounded-full border border-line px-2.5 py-1 hover:bg-surface-2"
              >
                Bỏ bù
              </button>
            </>
          ) : (
            <span className="text-ink-muted">
              Ngón cái ngắn hơn nên tới vạch chậm hơn các ngón khác. Bật camera rồi bấm để máy đo và nâng vạch riêng cho ngón cái.
            </span>
          )}
          {thumbCalResult && (
            <span className="basis-full text-emerald-700" data-testid="camera-thumb-result">
              {thumbCalResult}
            </span>
          )}
        </div>
      )}

      {mode === "air" && (
        <Guide
          compact={compact}
          summary="Cách chơi: giơ tay phía trên vạch vàng, hạ đầu ngón qua vạch để nhấn"
          defaultOpen={!compact}
        >
          <AirGuide target={instrumentName ? "dây" : "phím"} />
        </Guide>
      )}

      {mode === "attribute" && (
        <Guide compact={compact} summary="Các bước chơi với đàn thật" defaultOpen={!compact || attributeProblem !== null}>
          <div className="rounded-xl border border-line bg-surface-2/60 p-3 text-xs leading-relaxed text-ink">
            <p className="font-semibold">Chơi với đàn thật</p>
            <p className="mt-0.5 text-ink-muted">
              Dùng khi bạn có đàn piano thật. Nốt nhạc do đàn báo về, camera chỉ nhận ngón nào đã bấm.
            </p>
            <ol className="mt-2 flex flex-col gap-2">
              <Step done={instrumentConnected} index={1}>
                <span>Kết nối đàn với máy:</span>
                <span className="mt-1 flex flex-wrap gap-2">
                  <button
                    onClick={inputs.toggleMidi}
                    disabled={!inputs.midiSupported}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      inputs.midiDevices ? "bg-brand text-white" : "border border-line bg-surface hover:bg-surface-2"
                    }`}
                  >
                    <Piano className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
                    {inputs.midiDevices ? `Đã bật MIDI (${midiCount} đàn)` : "Kết nối MIDI"}
                  </button>
                  <button
                    onClick={inputs.toggleMic}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                      inputs.micOn ? "bg-brand text-white" : "border border-line bg-surface hover:bg-surface-2"
                    }`}
                  >
                    <Mic className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
                    {inputs.micOn ? "Micro đang nghe" : "Dùng micro"}
                  </button>
                </span>
                <span className="mt-1 block text-ink-muted">
                  Đàn điện có cổng USB/MIDI: cắm cáp vào máy rồi bấm Kết nối MIDI, máy phát tiếng piano theo phím bạn bấm. Đàn
                  cơ hoặc đàn không có cổng MIDI: bấm Dùng micro, máy nghe tiếng đàn và KHÔNG phát thêm tiếng (bạn nghe tiếng
                  của chính cây đàn). Micro chỉ nhận mỗi lần một nốt.
                </span>
                {midiCount === 0 && <span className="mt-1 block text-amber-700">Đã bật MIDI nhưng chưa thấy đàn nào đang cắm.</span>}
                {!inputs.midiSupported && (
                  <span className="mt-1 block text-amber-700">Trình duyệt này không hỗ trợ MIDI (Safari). Hãy dùng Chrome hoặc Edge.</span>
                )}
                {inputs.error && <span className="mt-1 block text-rose-700">{inputs.error}</span>}
              </Step>
              <Step done={!needsCalibration} index={2}>
                Bật camera, đặt camera nhìn thấy trọn bàn phím đàn thật, bấm{" "}
                <strong className="font-semibold">Hiệu chỉnh 4 góc</strong> rồi bấm lần lượt 4 góc bàn phím trên hình (từ{" "}
                {letterName(layout.lowMidi)} tới {letterName(layout.highMidi)}).
              </Step>
              <Step done={lastAttr !== null} index={3}>
                Chơi trên đàn thật. Phím vừa chơi sáng trên bàn phím màn hình kèm số ngón camera nhận được.
                {lastAttr && (
                  <span className="mt-1 block font-semibold text-ink">
                    Vừa chơi {letterName(lastAttr.midi)} - tay {lastAttr.hand === "left" ? "trái" : "phải"}, ngón {lastAttr.finger}
                  </span>
                )}
              </Step>
            </ol>
            <p className="mt-2 text-ink-muted">
              Không có đàn thật?{" "}
              <button onClick={() => changeMode("air")} className="font-semibold text-brand underline underline-offset-2">
                Dùng chế độ Trên không
              </button>
              .
            </p>
          </div>
        </Guide>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button
          onClick={() => setCalibrating([])}
          disabled={!enabled}
          className={`rounded-lg px-3 py-1.5 font-semibold transition disabled:opacity-40 ${
            needsCalibration && enabled ? "animate-pulse bg-brand text-white" : "border border-line hover:bg-surface-2"
          }`}
        >
          <Crosshair className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
          Hiệu chỉnh 4 góc
        </button>
        {corners && (
          <button onClick={() => setCorners(null)} className="rounded-full border border-line px-3 py-1.5 hover:bg-surface-2">
            {mode === "air" ? "Đặt lại khung" : "Xóa hiệu chỉnh"}
          </button>
        )}
        <label className="ml-auto flex items-center gap-2 text-xs text-ink">
          <input
            type="checkbox"
            checked={postureOn}
            onChange={(e) => {
              setPostureOn(e.target.checked);
              if (!e.target.checked) setIssues([]);
            }}
          />
          Nhận xét tư thế tay
        </label>
        <label className="flex items-center gap-2 text-xs text-ink">
          <input type="checkbox" checked={swapHands} onChange={(e) => setSwapHands(e.target.checked)} />
          Đảo tay trái/phải
        </label>
      </div>

      {enabled && status === "running" && handCount === 0 && (
        <div className="rounded-xl border border-amber-300/25 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
          <p className="font-semibold">Camera chưa thấy bàn tay. Thử lần lượt:</p>
          <ul className="mt-1 list-disc pl-5">
            <li>Bật đèn phía trước mặt; tránh ngồi quay lưng về cửa sổ hoặc đèn (ảnh bị mờ trắng, bàn tay chìm vào nền).</li>
            <li>Lau ống kính camera nếu hình bị mờ như có sương.</li>
            <li>Đưa TRỌN bàn tay vào khung hình, kể cả các đầu ngón; không để tay che mặt.</li>
            <li>Giữ bàn tay ổn định trong vài giây; chuyển động quá nhanh làm ảnh nhòe và mất dấu ngón.</li>
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Bố cục gọn (trang Học bài): hướng dẫn thu vào một mục mở ra được để video nằm sát vùng nốt rơi trên điện thoại (đo
 * 2026-09-19 ở 390x844: hướng dẫn mở sẵn đẩy vùng nốt rơi xuống dưới video khoảng 490px). Bố cục thường: luôn mở.
 * `defaultOpen` đổi thì mục tự mở/đóng theo (ví dụ đàn thật đã sẵn sàng thì tự thu lại), người dùng vẫn tự mở/đóng được.
 */
function Guide({ compact, summary, defaultOpen, children }: { compact: boolean; summary: string; defaultOpen: boolean; children: ReactNode }) {
  if (!compact) return <>{children}</>;
  return (
    <details open={defaultOpen} className="group rounded-xl border border-line text-xs">
      <summary className="cursor-pointer select-none px-3 py-2 font-semibold text-ink">{summary}</summary>
      <div className="px-1 pb-1">{children}</div>
    </details>
  );
}

function Step({ done, index, children }: { done: boolean; index: number; children: ReactNode }) {
  return (
    <li className="flex gap-2">
      {done ? (
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label={`Bước ${index}: xong`} />
      ) : (
        <Circle className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-label={`Bước ${index}: chưa xong`} />
      )}
      <span className="min-w-0">
        <span className="font-semibold">Bước {index}. </span>
        {children}
      </span>
    </li>
  );
}

/** Cách chơi trên không, kèm chú thích ký hiệu đầu ngón vẽ trên video. */
function AirGuide({ target }: { target: "phím" | "dây" }) {
  return (
    <div className="rounded-xl border border-line bg-surface-2/60 p-3 text-xs leading-relaxed text-ink">
      <p className="font-semibold">Chơi trên không (không cần đàn)</p>
      <ol className="mt-1 list-decimal pl-5">
        <li>
          Kéo vạch nhấn (đường nét đứt màu vàng) lên xuống trên video cho vừa tầm tay: tì khuỷu tay lên bàn rồi giơ bàn tay
          lên là vừa. Kéo trong khung để dời cả khung. Máy nhớ vị trí này.
        </li>
        <li>Giơ bàn tay lên PHÍA TRÊN vạch nhấn.</li>
        <li>
          Đưa đầu ngón xuống qua vạch để {target === "dây" ? "gảy" : "nhấn"}: {target} sáng lên ngay trên video và bên dưới
          nốt rơi, có tiếng.
        </li>
        <li>Nhấc ngón lên khỏi vạch rồi hạ xuống lần nữa để {target === "dây" ? "gảy tiếp" : "nhấn tiếp"}.</li>
        <li>
          Hạ dứt khoát ngón cần nhấn, sâu hơn hẳn các ngón bên cạnh. Ngón bị kéo theo mà xuống nông hơn sẽ không kêu (chấm
          xám), nên không lo kêu thêm nốt. Ngón cái ngắn hơn nên không bị tính là ngón kéo theo; bấm “Hiệu chỉnh ngón cái”
          để máy nâng vạch riêng cho ngón cái.
        </li>
        <li>Hợp âm: khi bài cần bấm từ 2 nốt cùng lúc ở một tay, tay đó hạ cả bàn tay là kêu đủ nốt.</li>
      </ol>
      {target === "phím" && (
        <p className="mt-1 flex items-center gap-1.5 text-ink-muted">
          <span className="inline-block size-3 shrink-0 rounded-sm border-2 border-guide bg-guide/30" aria-hidden />
          Khi học bài: ô viền xanh ngọc là phím cần nhấn tiếp theo, số tròn phía trên là ngón nên dùng.
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-ink-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-full border-[3px] border-hand-right bg-white" aria-hidden />
          Sẵn sàng nhấn
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3.5 rounded-full bg-hand-right ring-2 ring-white" aria-hidden />
          Đang nhấn
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-full bg-slate-400" aria-hidden />
          Nằm sẵn trong khung, chưa nhấn được
        </span>
      </div>
      <p className="mt-1 text-ink-muted">Chơi trên không chỉ để làm quen phím; muốn chấm điểm chính xác hãy dùng đàn thật.</p>
    </div>
  );
}

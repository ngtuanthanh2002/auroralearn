"use client";

import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { useEffect, useRef, useState, type RefObject } from "react";
import { attributeFinger, mapFingertips, resolveHandLabels, SingleHandLabelStabilizer, type FingertipOnKeyboard, type TrackedHand } from "@/lib/hand/fingerKeyMapper";
import { HAND_CONNECTIONS, HAND_MODEL_URL, MEDIAPIPE_WASM_BASE } from "@/lib/hand/handConstants";
import type { HandWorkerRequest, HandWorkerResponse, WorkerHandResult } from "@/lib/hand/handWorkerProtocol";
import { applyHomography, computeHomography, invertHomography, type Homography, type Point2 } from "@/lib/hand/homography";
import { FINGER_JOINTS, FINGERS } from "@/lib/hand/landmarks";
import { LandmarkSetFilter, PRESS_ONE_EURO, type OneEuroParams } from "@/lib/hand/oneEuroFilter";
import { DEFAULT_AIR_FRAME } from "@/lib/hand/airFrame";
import {
  DEFAULT_ZONE_PRESS,
  keyUnderX,
  ZonePressDetector,
  type FingerOffsets,
  type ZoneFingerState,
  type ZonePressEvent,
  type ZonePressParams,
} from "@/lib/hand/zonePress";
import { getInputBus } from "@/lib/input/sharedBus";
import { isBlackKey, letterName, solfegeName, type KeyboardLayout } from "@/lib/music/notes";
import { usePianoStore, type ActiveKey, type GuideKey, type HoverKey } from "@/lib/state/pianoStore";
import type { Finger, Hand } from "@/lib/song/types";

/**
 * attribute: đàn thật + MIDI/micro báo nốt, camera chỉ xác định ngón (chính xác nhất).
 * air: chơi trên không - đầu ngón đi xuống qua vạch nhấn (cạnh trên khung vàng) thì nhấn phím (`lib/hand/zonePress.ts`).
 * Chế độ bàn phím giấy đã bỏ theo yêu cầu chủ dự án (2026-09-14).
 */
export type CameraMode = "attribute" | "air";

/**
 * Ngưỡng tin cậy MediaPipe cho phát hiện / hiện diện / theo dõi tay (mặc định của thư viện là 0.5).
 * Đo 2026-09-14 (E2E camera giả, 15 s mỗi lần): video tay đánh đàn làm mờ + tăng sáng (giả lập webcam ngược sáng):
 * 0.5 → 0.86 tay/khung, 18% khung không thấy tay; 0.4 → 0.83; 0.3 → 1.05, 8%. Video phòng không có người:
 * 0.5 và 0.3 đều 0 tay nhận nhầm. Chưa thử cảnh có mặt/cánh tay không thấy bàn tay.
 */
const DEFAULT_HAND_CONFIDENCE = 0.3;

export type TrackingStatus = "idle" | "starting" | "running" | "error";

export interface FingerAttribution {
  midi: number;
  hand: Hand;
  finger: Finger;
  time: number;
}

export interface UseHandTrackingOptions {
  enabled: boolean;
  /** Phần tử video/canvas do component sở hữu (luôn được render). */
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  mode: CameraMode;
  layout: KeyboardLayout;
  /** 4 góc vùng phím theo toạ độ HIỂN THỊ (đã lật gương nếu mirrored): trong-trái, trong-phải, ngoài-phải, ngoài-trái. */
  corners: Point2[] | null;
  mirrored: boolean;
  swapHands: boolean;
  filter: OneEuroParams;
  /**
   * Ngón được phép nhấn ở chế độ "Trên không". Không truyền = mọi ngón. Người mới chọn ít ngón thì đỡ ra nhiều nốt cùng
   * lúc khi hạ cả bàn tay (khách báo 2026-09-19: "đưa tay lên 1 lát nó cũng loạn").
   */
  pressFingers?: ReadonlySet<Finger>;
  /**
   * Trên không: mỗi lần hạ tay chỉ ngón sâu nhất nhấn (xem ZonePressUpdateOptions.singlePerHand). Tay đang được bài
   * yêu cầu bấm từ 2 nốt (phím gợi ý `pianoStore.guide` có từ 2 phím của tay đó) được tự miễn để hạ cả bàn tay ra hợp
   * âm (khách 2026-11-22: "tay trái mình đàn hợp âm mà web chưa bấm 3 ngón 1 lần được").
   */
  singlePerHand?: boolean;
  /** Trên không: độ lệch dọc của ngón cái theo tay, đo bằng bước hiệu chỉnh trong CameraPanel. */
  fingerOffsets?: FingerOffsets;
  /** Trên không: gọi mỗi khung với đầu ngón (bộ lọc ít trễ) trên mặt phẳng khung vàng, để thu mẫu hiệu chỉnh ngón cái. */
  onPressTips?: (tips: readonly FingertipOnKeyboard[], time: number) => void;
  /**
   * Bố cục làn (không có phím đen) là của nhạc cụ nào: "folk" (đàn tranh, đàn nguyệt: ghi Đô Rê Mi) hay "piano" (làn
   * "nốt trong bài" / "phím trắng" của chế độ Trên không: ghi C4, F#4 vì có thể có hai nốt cùng tên khác quãng tám).
   */
  laneStyle?: "folk" | "piano";
  onAttribution?: (a: FingerAttribution) => void;
  /** Gọi mỗi frame sau khi lọc nhiễu (ví dụ để phân tích tư thế). aspect = rộng/cao khung hình. */
  onFrame?: (hands: readonly TrackedHand[], aspect: number, time: number) => void;
}

/** Vùng mặc định cho chế độ trên không (toạ độ hiển thị). Giá trị và lý do: lib/hand/airFrame.ts. */
export const DEFAULT_AIR_CORNERS: Point2[] = DEFAULT_AIR_FRAME;

/** Tay được bài yêu cầu bấm từ 2 nốt cùng lúc (theo phím gợi ý) -> được hạ nhiều ngón ở chế độ Trên không. */
export function chordHandsFromGuide(guide: Readonly<Record<number, GuideKey>>): Set<Hand> {
  const count: Record<Hand, number> = { left: 0, right: 0 };
  for (const g of Object.values(guide)) if (g.hand) count[g.hand]++;
  const out = new Set<Hand>();
  if (count.left >= 2) out.add("left");
  if (count.right >= 2) out.add("right");
  return out;
}

/**
 * Trên không: chỉ đánh dấu phím sẽ nhấn khi đầu ngón (đã sẵn sàng) ở gần vạch, cao hơn vạch tối đa bấy nhiêu chiều cao
 * khung. Trước 2026-09-19 là 0.6 nên cả năm ngón đang giơ cao đều đánh dấu phím, khách không phân biệt được phím nào
 * vừa được nhấn. Giá trị khởi điểm, chưa đo với người dùng thật.
 */
const AIR_HOVER_ABOVE = 0.25;

/**
 * Bề ngang khung hình gửi vào bộ nhận diện. MediaPipe tự thu nhỏ ảnh về kích thước đầu vào của model (nhỏ hơn nhiều),
 * nên gửi khung 1280 px chỉ tốn thêm thời gian sao chép và tải GPU. Khách báo 2026-09-19 máy chạy 8-12 khung hình/giây.
 */
const DETECT_FRAME_WIDTH = 640;

/** Kích thước thu nhỏ cho `createImageBitmap`; giữ nguyên tỉ lệ. Khung đã nhỏ hơn thì không phóng to. */
function detectFrameSize(video: HTMLVideoElement): ImageBitmapOptions {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h || w <= DETECT_FRAME_WIDTH) return {};
  return { resizeWidth: DETECT_FRAME_WIDTH, resizeHeight: Math.round((h * DETECT_FRAME_WIDTH) / w), resizeQuality: "low" };
}

/** Thời gian chờ worker khởi tạo (tải wasm + model) trước khi lui về chạy trên luồng chính. */
const WORKER_INIT_TIMEOUT_MS = 45000;

export function useHandTracking(options: UseHandTrackingOptions) {
  const [status, setStatus] = useState<TrackingStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [fps, setFps] = useState(0);
  const [delegate, setDelegate] = useState<"GPU" | "CPU" | null>(null);
  const [handCount, setHandCount] = useState(0);
  /** Nốt gần nhất nhấn bằng vạch nhấn (chế độ trên không). */
  const [lastPress, setLastPress] = useState<FingerAttribution | null>(null);
  /** Nhận diện chạy trong Web Worker (true) hay lui về luồng chính (false). */
  const [inWorker, setInWorker] = useState<boolean | null>(null);
  /** Trên không: số ngón đang nằm trong khung mà chưa đi qua vạch (phải nhấc lên mới nhấn được). */
  const [blockedFingers, setBlockedFingers] = useState(0);

  // Giữ tùy chọn mới nhất cho vòng lặp mà không khởi động lại camera.
  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });

  const latestTips = useRef<FingertipOnKeyboard[]>([]);

  const { enabled, videoRef, canvasRef } = options;

  useEffect(() => {
    if (!enabled) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    let cancelled = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let landmarker: HandLandmarker | null = null;
    let worker: Worker | null = null;
    let workerBusy = false;
    // Hủy lời chờ worker khởi tạo khi tắt camera giữa chừng: không để hẹn giờ 45 s chạy tiếp rồi dựng MediaPipe ở luồng chính.
    let abortWorkerInit: (() => void) | null = null;
    /** Thời điểm video (giây) của khung đang gửi worker; chỉ có 1 khung đang xử lý nhờ workerBusy. */
    let pendingVideoTime = 0;
    const bus = getInputBus();
    const filters = new Map<Hand, LandmarkSetFilter>();
    // Bộ lọc riêng, ít trễ, chỉ cho nhấn bằng vạch (bộ lọc hiển thị mượt hơn nhưng trễ hơn).
    const pressFilters = new Map<Hand, LandmarkSetFilter>();
    // Công cụ đo có thể đặt window.__PIANOAI_ZONE_PARAMS__ để quét ngưỡng nhấn (tools/camera-eval/air-jitter-test.js);
    // người dùng thường không có biến này nên luôn chạy ngưỡng mặc định.
    const zoneOverride = (window as unknown as { __PIANOAI_ZONE_PARAMS__?: Partial<ZonePressParams> }).__PIANOAI_ZONE_PARAMS__;
    const zone = new ZonePressDetector(zoneOverride ? { ...DEFAULT_ZONE_PRESS, ...zoneOverride } : DEFAULT_ZONE_PRESS);
    const handLabels = new SingleHandLabelStabilizer();
    let presentHands = new Set<Hand>();
    let lastVideoTime = -1;
    let fpsEma = 0;
    let lastDetect = 0;
    let lastUiUpdate = 0;
    let lastHoverSig = "";

    /** Xử lý một kết quả nhận diện. `nowMs` = thời điểm chụp khung hình (performance.now). */
    const processResult = (result: WorkerHandResult, nowMs: number, detectMs: number, videoTime: number) => {
      const t = nowMs / 1000;
      if (lastDetect > 0 && nowMs > lastDetect) {
        const inst = 1000 / (nowMs - lastDetect);
        fpsEma = fpsEma === 0 ? inst : fpsEma * 0.9 + inst * 0.1;
      }
      lastDetect = nowMs;

      const o = optsRef.current;
      const toImage = (p: Point2): Point2 => (o.mirrored ? { x: 1 - p.x, y: p.y } : p);
      // Trên không dùng khung mặc định khi chưa chỉnh. Đàn thật PHẢI hiệu chỉnh 4 góc theo đàn thật: chưa có thì không
      // chiếu phím, không đánh dấu ngón (trước 2026-09-19 dùng nhầm khung của chế độ trên không).
      const cornersSource = o.mode === "air" ? (o.corners ?? DEFAULT_AIR_CORNERS) : o.corners;
      const cornersImage = cornersSource && cornersSource.length === 4 ? cornersSource.map(toImage) : [];
      const planeCorners: Point2[] = [
        { x: 0, y: 0 },
        { x: o.layout.whiteKeyCount, y: 0 },
        { x: o.layout.whiteKeyCount, y: 1 },
        { x: 0, y: 1 },
      ];
      let H: Homography | null = null;
      if (cornersImage.length === 4) {
        try {
          H = computeHomography(cornersImage, planeCorners);
        } catch {
          H = null;
        }
      }

      // Tay + lọc nhiễu
      const tracked: TrackedHand[] = [];
      const pressLandmarks = new Map<Hand, TrackedHand["landmarks"]>();
      const seen = new Set<Hand>();
      const wristX = result.landmarks.map((lms) => lms[0]?.x ?? 0.5);
      const labels = handLabels.stabilize(
        resolveHandLabels(
          wristX,
          result.landmarks.map((_, i) => result.handedness[i]?.categoryName ?? "Right"),
          o.swapHands,
        ),
        wristX,
      );
      result.landmarks.forEach((lms, i) => {
        const category = result.handedness[i];
        const hand = labels[i];
        if (seen.has(hand)) return; // hai tay bị gán trùng nhãn → giữ tay đầu tiên
        seen.add(hand);
        let f = filters.get(hand);
        if (!f) {
          f = new LandmarkSetFilter(21, o.filter);
          filters.set(hand, f);
        }
        f.setParams(o.filter);
        tracked.push({ hand, score: category?.score ?? 0, landmarks: f.filter(lms, t) });
        let pf = pressFilters.get(hand);
        if (!pf) {
          pf = new LandmarkSetFilter(21, PRESS_ONE_EURO);
          pressFilters.set(hand, pf);
        }
        pressLandmarks.set(hand, pf.filter(lms, t));
      });

      // Tay biến mất → reset bộ lọc (phím đang nhấn được ZonePressDetector nhả khi ngón không còn trong danh sách)
      for (const hand of presentHands) {
        if (seen.has(hand)) continue;
        filters.get(hand)?.reset();
        pressFilters.get(hand)?.reset();
      }
      presentHands = seen;

      const tips = H ? mapFingertips(tracked, H, o.layout) : [];
      latestTips.current = tips;

      // Nhấn bằng vạch (chỉ chế độ trên không), dùng đầu ngón từ bộ lọc ít trễ
      const emitZone = (ev: ZonePressEvent) => {
        if (ev.type === "press") {
          bus.emit({ type: "noteon", midi: ev.midi, velocity: 0.8, time: t, source: "camera", hand: ev.hand, finger: ev.finger });
          setLastPress({ midi: ev.midi, hand: ev.hand, finger: ev.finger, time: t });
        } else {
          bus.emit({ type: "noteoff", midi: ev.midi, velocity: 0, time: t, source: "camera", hand: ev.hand, finger: ev.finger });
        }
      };
      let pressTips: FingertipOnKeyboard[] = [];
      if (o.mode === "air" && H) {
        const pressTracked = tracked.map((h) => ({ ...h, landmarks: pressLandmarks.get(h.hand) ?? h.landmarks }));
        pressTips = mapFingertips(pressTracked, H, o.layout);
        o.onPressTips?.(pressTips, t);
        zone
          .update(pressTips, o.layout, {
            time: t,
            fingers: o.pressFingers,
            singlePerHand: o.singlePerHand,
            chordHands: chordHandsFromGuide(usePianoStore.getState().guide),
            fingerOffsets: o.fingerOffsets,
          })
          .forEach(emitZone);
      } else {
        zone.releaseAll().forEach(emitZone);
      }
      const fingerStates = zone.fingerStates();

      // Đánh dấu phím: đàn thật → phím dưới đầu ngón; trên không → CHỈ ngón đã sẵn sàng và ở gần vạch (phím sẽ nhấn).
      // Phím đang nhấn không đánh dấu thêm: nó đã sáng hẳn lên, hai kiểu hiển thị chồng nhau làm khó phân biệt.
      const hover: Record<number, HoverKey> = {};
      if (o.mode === "air") {
        for (const tip of pressTips) {
          const st = fingerStates.get(`${tip.hand}:${tip.finger}`);
          if (st?.phase !== "armed" || tip.plane.y < -AIR_HOVER_ABOVE) continue;
          const midi = keyUnderX(o.layout, tip.plane.x);
          if (midi !== null) hover[midi] = { hand: tip.hand, finger: tip.finger };
        }
      } else {
        for (const tip of tips) {
          if (tip.midi !== null && tip.plane.y >= 0 && tip.plane.y <= 1) hover[tip.midi] = { hand: tip.hand, finger: tip.finger };
        }
      }
      const sig = Object.entries(hover)
        .map(([m, h]) => `${m}${h.hand[0]}${h.finger}`)
        .join(",");
      if (sig !== lastHoverSig) {
        lastHoverSig = sig;
        usePianoStore.getState().setHover(hover);
      }

      // Ghi dữ liệu để đo/tinh chỉnh: chỉ khi test gắn sẵn mảng window.__PIANOAI_HAND_RECORD__.
      const rec = (window as unknown as { __PIANOAI_HAND_RECORD__?: unknown[] }).__PIANOAI_HAND_RECORD__;
      if (rec) {
        rec.push({
          t,
          vt: videoTime,
          detectMs,
          raw: result.landmarks.map((l, i) => ({ label: labels[i], lm: l.map((p) => [p.x, p.y, p.z]) })),
          hands: tracked.map((h) => ({ hand: h.hand, lm: h.landmarks.map((p) => [p.x, p.y]) })),
          tips: tips.map((tp) => ({ hand: tp.hand, finger: tp.finger, midi: tp.midi, py: tp.plane.y })),
        });
      }

      o.onFrame?.(tracked, video.videoWidth / Math.max(1, video.videoHeight), t);
      drawOverlay(canvas, video, {
        hands: tracked,
        tips,
        fingerStates,
        active: usePianoStore.getState().active,
        guide: o.mode === "air" ? usePianoStore.getState().guide : {},
        laneStyle: o.laneStyle ?? "folk",
        cornersImage,
        H,
        layout: o.layout,
        mode: o.mode,
      });

      if (nowMs - lastUiUpdate > 500) {
        lastUiUpdate = nowMs;
        setFps(Math.round(fpsEma));
        setHandCount(tracked.length);
        let blocked = 0;
        for (const st of fingerStates.values()) if (st.phase === "blocked") blocked++;
        setBlockedFingers(blocked);
      }
    };

    const onWorkerMessage = (event: MessageEvent<HandWorkerResponse>) => {
      const msg = event.data;
      if (msg.type === "result") {
        workerBusy = false;
        if (!cancelled) processResult(msg.result, msg.timestamp, msg.detectMs, pendingVideoTime);
      } else if (msg.type === "error") {
        workerBusy = false;
        console.warn("Hand worker lỗi khi nhận diện", msg.message);
      }
    };

    const startWorker = () =>
      new Promise<"GPU" | "CPU">((resolve, reject) => {
        const w = new Worker(new URL("../lib/hand/handWorker.ts", import.meta.url), { type: "module" });
        worker = w;
        const timer = setTimeout(() => reject(new Error("Hand worker khởi tạo quá lâu")), WORKER_INIT_TIMEOUT_MS);
        abortWorkerInit = () => {
          clearTimeout(timer);
          reject(new Error("Đã tắt camera"));
        };
        w.onmessage = (event: MessageEvent<HandWorkerResponse>) => {
          const msg = event.data;
          if (msg.type === "ready") {
            clearTimeout(timer);
            abortWorkerInit = null;
            w.onmessage = onWorkerMessage;
            // Worker chết sau khi đã chạy (hết bộ nhớ, lỗi wasm): trước đây `workerBusy` kẹt ở true và camera đứng im
            // trong khi trạng thái vẫn báo "đang chạy".
            w.onerror = (event) => {
              workerBusy = false;
              console.error("Hand worker dừng đột ngột", event.message);
              if (cancelled) return;
              cancelAnimationFrame(raf);
              setStatus("error");
              setError("Nhận diện tay dừng đột ngột. Hãy tắt rồi bật lại camera.");
            };
            resolve(msg.delegate);
          } else if (msg.type === "error") {
            clearTimeout(timer);
            reject(new Error(msg.message));
          }
        };
        w.onerror = (event) => {
          clearTimeout(timer);
          reject(new Error(event.message || "Hand worker lỗi"));
        };
        // Test có thể gắn window.__PIANOAI_HAND_CONF__ để đo ảnh hưởng của ngưỡng tin cậy; người dùng thường dùng mặc định.
        const override = (window as unknown as { __PIANOAI_HAND_CONF__?: number }).__PIANOAI_HAND_CONF__;
        const init: HandWorkerRequest = {
          type: "init",
          wasmBase: new URL(MEDIAPIPE_WASM_BASE, window.location.origin).href,
          modelUrl: HAND_MODEL_URL,
          numHands: 2,
          minConfidence: typeof override === "number" ? override : DEFAULT_HAND_CONFIDENCE,
        };
        w.postMessage(init);
      });

    const start = async () => {
      setStatus("starting");
      setError(null);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          // Tắt camera (hoặc rời trang) trong lúc trình duyệt còn hỏi quyền: dọn dẹp đã chạy khi `stream` còn null,
          // nên phải tự dừng ở đây, nếu không đèn camera sáng mãi tới khi tải lại trang.
          stream.getTracks().forEach((tr) => tr.stop());
          stream = null;
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (cancelled) return; // dọn dẹp đã chạy: đừng tạo worker mới mà không ai terminate
        try {
          const d = await startWorker();
          if (cancelled) return;
          setDelegate(d);
          setInWorker(true);
        } catch (workerError) {
          if (cancelled) return;
          console.warn("Không chạy được nhận diện tay trong Web Worker, chuyển về luồng chính", workerError);
          worker?.terminate();
          worker = null;
          // Chỉ nạp thư viện MediaPipe ở luồng chính khi worker hỏng (xem lib/hand/handConstants.ts).
          const { createHandTracker } = await import("@/lib/hand/handTracker");
          const created = await createHandTracker();
          if (cancelled) {
            created.landmarker.close();
            return;
          }
          landmarker = created.landmarker;
          setDelegate(created.delegate);
          setInWorker(false);
        }
        setStatus("running");
        raf = requestAnimationFrame(loop);
      } catch (e) {
        if (cancelled) return;
        setStatus("error");
        setError(e instanceof Error ? e.message : String(e));
      }
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (video.readyState < 2 || video.currentTime === lastVideoTime) return;

      if (worker) {
        if (workerBusy) return; // bỏ khung khi worker còn bận: không dồn hàng đợi, không tăng trễ
        lastVideoTime = video.currentTime;
        pendingVideoTime = lastVideoTime;
        workerBusy = true;
        const w = worker;
        const capturedAt = performance.now();
        createImageBitmap(video, detectFrameSize(video))
          .then((bitmap) => {
            if (cancelled || worker !== w) {
              bitmap.close();
              workerBusy = false;
              return;
            }
            const frame: HandWorkerRequest = { type: "frame", bitmap, timestamp: capturedAt };
            w.postMessage(frame, [bitmap]);
          })
          .catch(() => {
            workerBusy = false;
          });
        return;
      }

      if (!landmarker) return;
      lastVideoTime = video.currentTime;
      const nowMs = performance.now();
      const r = landmarker.detectForVideo(video, nowMs);
      processResult(
        {
          landmarks: r.landmarks,
          handedness: r.handedness.map((h) => ({ categoryName: h[0]?.categoryName ?? "Right", score: h[0]?.score ?? 0 })),
        },
        nowMs,
        performance.now() - nowMs,
        lastVideoTime,
      );
    };

    // ① Gán ngón cho nốt đến từ đàn thật / các nguồn không phải camera
    const unsubscribe = bus.subscribe((ev) => {
      const o = optsRef.current;
      if (o.mode !== "attribute" || ev.type !== "noteon" || ev.source === "camera") return;
      const tip = attributeFinger(ev.midi, latestTips.current, o.layout);
      if (!tip) return;
      usePianoStore.getState().annotate(ev.midi, { hand: tip.hand, finger: tip.finger });
      o.onAttribution?.({ midi: ev.midi, hand: tip.hand, finger: tip.finger, time: ev.time });
    });

    void start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      unsubscribe();
      bus.releaseAll("camera");
      usePianoStore.getState().setHover({});
      setBlockedFingers(0);
      abortWorkerInit?.();
      abortWorkerInit = null;
      if (worker) {
        const close: HandWorkerRequest = { type: "close" };
        worker.postMessage(close);
        worker.terminate();
        worker = null;
      }
      landmarker?.close();
      stream?.getTracks().forEach((tr) => tr.stop());
      video.srcObject = null;
      setStatus("idle");
    };
  }, [enabled, videoRef, canvasRef]);

  return { status, error, fps, delegate, handCount, lastPress, inWorker, blockedFingers };
}

/**
 * Cùng giá trị với token trong `globals.css` (--hand-right, --hand-left, --hit, --wrong, --neutral-press) để video và bàn
 * phím dùng CHUNG một bảng màu. Trước 2026-09-19 video còn dùng bảng màu cũ (tay trái xanh, tay phải cam), ngược với
 * bàn phím (tay phải xanh, tay trái cam).
 */
const HAND_COLORS: Record<Hand, string> = { right: "#2f4bd8", left: "#d97706" };
const HIT_COLOR = "#0d9488";
const WRONG_COLOR = "#dc2626";
const NEUTRAL_PRESS_COLOR = "#2f4bd8";
const BLOCKED_TIP_COLOR = "#94a3b8";
/** Màu "gợi ý" của bảng màu dữ liệu (globals.css --guide / mint của logo). */
const GUIDE_COLOR = "#17e0bc";
const GUIDE_TEXT_BG = "#0e186f";
/** Độ sâu phím đen theo chiều cao khung (khớp hình vẽ phím đen). */
const BLACK_KEY_DEPTH = 0.62;

function activeKeyColor(a: ActiveKey): string {
  if (a.status === "hit") return HIT_COLOR;
  if (a.status === "wrong") return WRONG_COLOR;
  if (a.hand) return HAND_COLORS[a.hand];
  return NEUTRAL_PRESS_COLOR;
}

interface OverlayInput {
  hands: TrackedHand[];
  tips: FingertipOnKeyboard[];
  /** Trạng thái từng ngón của chế độ trên không (rỗng ở chế độ đàn thật). */
  fingerStates: ReadonlyMap<string, ZoneFingerState>;
  /** Phím đang kêu (mọi nguồn: camera, MIDI, micro, chuột), kèm trạng thái chấm điểm. */
  active: Readonly<Record<number, ActiveKey>>;
  /** Phím bài đang chờ / sắp tới (trang Học bài, Học cơ bản), vẽ lên video để người mới nhìn tay là biết bấm đâu. */
  guide: Readonly<Record<number, GuideKey>>;
  laneStyle: "folk" | "piano";
  cornersImage: Point2[];
  H: Homography | null;
  layout: KeyboardLayout;
  mode: CameraMode;
}

function drawOverlay(canvas: HTMLCanvasElement, video: HTMLVideoElement, input: OverlayInput) {
  const { hands, tips, fingerStates, active, guide, laneStyle, cornersImage, H, layout, mode } = input;
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);
  // Canvas bị lật gương bằng CSS cùng video (CameraPanel: -scale-x-100) → chữ phải lật lại mới đọc được.
  const flipped = canvas.classList.contains("-scale-x-100");

  // Lưới phím chiếu lên ảnh + phím đang kêu tô đậm ngay trên video
  if (H) {
    let Hinv: Homography | null = null;
    try {
      Hinv = invertHomography(H);
    } catch {
      Hinv = null;
    }
    if (Hinv) {
      const inv = Hinv;
      const px = (p: Point2) => {
        const q = applyHomography(inv, p);
        return [q.x * w, q.y * h] as const;
      };
      const keyPath = (x0: number, x1: number, depth: number) => {
        const pts = [px({ x: x0, y: 0 }), px({ x: x1, y: 0 }), px({ x: x1, y: depth }), px({ x: x0, y: depth })];
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
        ctx.closePath();
      };
      const fillPressed = (black: boolean) => {
        for (const k of layout.keys) {
          const a = active[k.midi];
          if (!a || k.black !== black) continue;
          const color = activeKeyColor(a);
          keyPath(k.x, k.x + k.width, black ? BLACK_KEY_DEPTH : 1);
          ctx.globalAlpha = 0.6;
          ctx.fillStyle = color;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.lineWidth = 4;
          ctx.strokeStyle = color;
          ctx.stroke();
        }
      };

      // Khách báo 19.09.26: bàn phím ảo "trong suốt, hòa vào nền" (vạch trắng 22%, phím đen 35%). Nay phủ nền tối cho cả
      // khung để vạch trắng nổi trên mọi phông (sáng hay tối), vạch đậm hơn, phím đen gần đặc.
      keyPath(0, layout.whiteKeyCount, 1);
      ctx.fillStyle = "rgba(10,14,40,0.38)";
      ctx.fill();
      fillPressed(false);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      for (let i = 0; i <= layout.whiteKeyCount; i++) {
        const [x0, y0] = px({ x: i, y: 0 });
        const [x1, y1] = px({ x: i, y: 1 });
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      for (const k of layout.keys) {
        if (!k.black || active[k.midi]) continue;
        keyPath(k.x, k.x + k.width, BLACK_KEY_DEPTH);
        ctx.fillStyle = "rgba(8,10,24,0.85)";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.stroke();
      }
      fillPressed(true);

      const lanesOnly = !layout.keys.some((k) => k.black);
      const pianoLanes = lanesOnly && laneStyle === "piano";
      // Làn nốt thăng của bố cục làn piano: tô tối như phím đen để vẫn nhận ra đâu là nốt thăng.
      if (pianoLanes) {
        for (const k of layout.keys) {
          if (!isBlackKey(k.midi) || active[k.midi]) continue;
          keyPath(k.x, k.x + k.width, 1);
          ctx.fillStyle = "rgba(8,10,24,0.55)";
          ctx.fill();
        }
      }

      // Phím cần nhấn tiếp theo: viền màu gợi ý quanh phím + số ngón đặt ngay trên vạch nhấn, chỗ đầu ngón đang chờ.
      // Người mới trước đây phải nhìn qua lại giữa video (tay mình) và bàn phím bên dưới (phím gợi ý) - khách báo
      // 2026-09-29 "khó với người chưa biết chơi".
      for (const k of layout.keys) {
        const g = guide[k.midi];
        if (!g || active[k.midi]) continue;
        const depth = k.black ? BLACK_KEY_DEPTH : 1;
        keyPath(k.x, k.x + k.width, depth);
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = GUIDE_COLOR;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 5;
        ctx.strokeStyle = GUIDE_COLOR;
        ctx.stroke();
        if (g.finger) {
          const [cx, cy] = px({ x: k.x + k.width / 2, y: 0 });
          const r = Math.max(11, Math.round(h * 0.035));
          ctx.save();
          ctx.translate(cx, cy - r - 6);
          if (flipped) ctx.scale(-1, 1);
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fillStyle = g.hand ? HAND_COLORS[g.hand] : GUIDE_TEXT_BG;
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = GUIDE_COLOR;
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.font = `800 ${Math.round(r * 1.2)}px system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(g.finger), 0, 1);
          ctx.restore();
        }
      }

      // Tên nốt trên video: bố cục làn (đàn tranh / đàn nguyệt, làn piano của chế độ Trên không) ghi mọi làn; bàn phím
      // piano đầy đủ ghi các nốt Đô.
      const [ax] = px({ x: 0, y: 1 });
      const [bx] = px({ x: 1, y: 1 });
      const laneWidthPx = Math.abs(bx - ax);
      const labelSize = Math.max(9, Math.min(Math.round(h * 0.034), Math.round(laneWidthPx * (lanesOnly ? 0.42 : 0.5))));
      ctx.font = `700 ${labelSize}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      for (const k of layout.keys) {
        if (active[k.midi] || k.black || (!lanesOnly && k.midi % 12 !== 0)) continue;
        const [cx, cy] = px({ x: k.x + k.width / 2, y: 0.9 });
        const text = lanesOnly && !pianoLanes ? solfegeName(k.midi) : letterName(k.midi);
        ctx.save();
        ctx.translate(cx, cy);
        if (flipped) ctx.scale(-1, 1);
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(8,10,24,0.9)";
        ctx.strokeText(text, 0, 0);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(text, 0, 0);
        ctx.restore();
      }

      // Tên nốt đang kêu, đặt giữa phím
      ctx.font = `700 ${Math.round(h * 0.04)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const k of layout.keys) {
        const a = active[k.midi];
        if (!a) continue;
        const [cx, cy] = px({ x: k.x + k.width / 2, y: k.black ? BLACK_KEY_DEPTH / 2 : 0.8 });
        const text = lanesOnly && !pianoLanes ? solfegeName(k.midi) : letterName(k.midi);
        const tw = ctx.measureText(text).width + h * 0.03;
        const th = h * 0.06;
        ctx.save();
        ctx.translate(cx, cy);
        if (flipped) ctx.scale(-1, 1);
        ctx.fillStyle = activeKeyColor(a);
        ctx.beginPath();
        ctx.roundRect(-tw / 2, -th / 2, tw, th, th / 4);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillText(text, 0, 0);
        ctx.restore();
      }
    }
  }

  if (cornersImage.length === 4) {
    ctx.strokeStyle = "rgba(224,184,106,1)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    cornersImage.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x * w, c.y * h) : ctx.lineTo(c.x * w, c.y * h)));
    ctx.closePath();
    ctx.stroke();
  }

  // Trên không: vạch nhấn = cạnh trên khung (trong-trái → trong-phải), vẽ đậm và có nhãn
  if (mode === "air" && cornersImage.length === 4) {
    const [a, b] = cornersImage;
    ctx.strokeStyle = "#e0b86a";
    ctx.lineWidth = 6;
    ctx.setLineDash([18, 10]);
    ctx.beginPath();
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
    ctx.stroke();
    ctx.setLineDash([]);
    // Neo chữ ở đầu vạch nằm bên TRÁI màn hình (khi lật, đó là điểm có x ảnh lớn hơn) để chữ chạy vào trong khung.
    const anchor = flipped === a.x <= b.x ? b : a;
    ctx.save();
    ctx.translate(anchor.x * w + (flipped ? -8 : 8), anchor.y * h - 12);
    if (flipped) ctx.scale(-1, 1);
    ctx.font = `600 ${Math.round(h * 0.035)}px system-ui, sans-serif`;
    ctx.fillStyle = "#e0b86a";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("Vạch nhấn", 0, 0);
    ctx.restore();
  }

  // Khung xương bàn tay
  for (const hand of hands) {
    const color = HAND_COLORS[hand.hand];
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.85;
    for (const c of HAND_CONNECTIONS) {
      const a = hand.landmarks[c.start];
      const b = hand.landmarks[c.end];
      ctx.beginPath();
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffffff";
    for (const p of hand.landmarks) {
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const f of FINGERS) {
      const tip = hand.landmarks[FINGER_JOINTS[f].tip];
      const x = tip.x * w;
      const y = tip.y * h;
      ctx.beginPath();
      if (mode === "air") {
        // Đang nhấn: chấm to đặc màu tay; sẵn sàng: vòng màu tay; nằm sẵn trong khung (chưa qua vạch): xám.
        const phase = fingerStates.get(`${hand.hand}:${f}`)?.phase ?? "idle";
        if (phase === "pressed") {
          ctx.arc(x, y, 12, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.shadowColor = color;
          ctx.shadowBlur = 18;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#ffffff";
          ctx.stroke();
        } else if (phase === "armed") {
          ctx.arc(x, y, 8, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = color;
          ctx.stroke();
        } else if (phase === "blocked") {
          ctx.arc(x, y, 7, 0, Math.PI * 2);
          ctx.fillStyle = BLOCKED_TIP_COLOR;
          ctx.fill();
        } else {
          ctx.arc(x, y, 5, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255,0.6)";
          ctx.fill();
        }
      } else {
        const onKey = tips.find((t) => t.hand === hand.hand && t.finger === f)?.midi != null;
        ctx.arc(x, y, onKey ? 9 : 6, 0, Math.PI * 2);
        ctx.fillStyle = onKey ? color : "rgba(255,255,255,0.6)";
        ctx.shadowColor = color;
        ctx.shadowBlur = onKey ? 16 : 0;
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
  }
}

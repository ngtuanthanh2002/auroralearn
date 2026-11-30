/**
 * Web Worker chạy MediaPipe Hand Landmarker ngoài luồng chính.
 * Đo 2026-09-14 (E2E, camera giả): nhận diện trên luồng chính mất ~46-57 ms/khung, 157 long task trong 15 s,
 * trang chỉ vẽ 20 khung hình/giây → giật. Worker giữ luồng chính rảnh cho video, phím và hiệu ứng.
 *
 * API đã kiểm tra trong vision.d.ts (@mediapipe/tasks-vision 1.0.1): detectForVideo nhận `ImageSource = TexImageSource`
 * (gồm ImageBitmap); tuỳ chọn `canvas?: HTMLCanvasElement | OffscreenCanvas` cho GPU delegate.
 * Bundle dùng `importScripts`, gặp TypeError (module worker) thì chuyển sang `self.import` để tải wasm.
 */
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import type { HandWorkerRequest, HandWorkerResponse } from "./handWorkerProtocol";

const scope = self as unknown as {
  postMessage: (message: HandWorkerResponse) => void;
  onmessage: ((event: MessageEvent<HandWorkerRequest>) => void) | null;
};

let landmarker: HandLandmarker | null = null;

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function init(msg: Extract<HandWorkerRequest, { type: "init" }>) {
  const vision = await FilesetResolver.forVisionTasks(msg.wasmBase);
  const common = {
    runningMode: "VIDEO" as const,
    numHands: msg.numHands,
    minHandDetectionConfidence: msg.minConfidence,
    minHandPresenceConfidence: msg.minConfidence,
    minTrackingConfidence: msg.minConfidence,
  };
  try {
    landmarker = await HandLandmarker.createFromOptions(vision, {
      ...common,
      canvas: new OffscreenCanvas(1, 1),
      baseOptions: { modelAssetPath: msg.modelUrl, delegate: "GPU" },
    });
    scope.postMessage({ type: "ready", delegate: "GPU" });
  } catch {
    landmarker = await HandLandmarker.createFromOptions(vision, {
      ...common,
      baseOptions: { modelAssetPath: msg.modelUrl, delegate: "CPU" },
    });
    scope.postMessage({ type: "ready", delegate: "CPU" });
  }
}

scope.onmessage = (event) => {
  const msg = event.data;
  if (msg.type === "init") {
    init(msg).catch((e) => scope.postMessage({ type: "error", message: errorText(e) }));
  } else if (msg.type === "frame") {
    try {
      if (!landmarker) return;
      const t0 = performance.now();
      const r = landmarker.detectForVideo(msg.bitmap, msg.timestamp);
      scope.postMessage({
        type: "result",
        timestamp: msg.timestamp,
        detectMs: performance.now() - t0,
        result: {
          landmarks: r.landmarks.map((hand) => hand.map((p) => ({ x: p.x, y: p.y, z: p.z }))),
          handedness: r.handedness.map((h) => ({ categoryName: h[0]?.categoryName ?? "Right", score: h[0]?.score ?? 0 })),
        },
      });
    } catch (e) {
      scope.postMessage({ type: "error", message: errorText(e) });
    } finally {
      msg.bitmap.close();
    }
  } else if (msg.type === "close") {
    landmarker?.close();
    landmarker = null;
  }
};

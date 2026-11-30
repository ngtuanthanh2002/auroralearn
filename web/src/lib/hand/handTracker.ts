import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { HAND_MODEL_URL, MEDIAPIPE_WASM_BASE } from "./handConstants";

export { HAND_CONNECTIONS, HAND_MODEL_URL, MEDIAPIPE_WASM_BASE } from "./handConstants";

export interface HandTrackerConfig {
  numHands?: number;
  /** Giá trị mặc định của MediaPipe là 0.5 cho cả ba ngưỡng. */
  minHandDetectionConfidence?: number;
  minHandPresenceConfidence?: number;
  minTrackingConfidence?: number;
  modelAssetPath?: string;
}

export interface CreatedTracker {
  landmarker: HandLandmarker;
  delegate: "GPU" | "CPU";
}

/** Tạo HandLandmarker chế độ VIDEO; thử GPU trước, lỗi thì lui về CPU. */
export async function createHandTracker(config: HandTrackerConfig = {}): Promise<CreatedTracker> {
  const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_BASE);
  const common = {
    runningMode: "VIDEO" as const,
    numHands: config.numHands ?? 2,
    minHandDetectionConfidence: config.minHandDetectionConfidence ?? 0.5,
    minHandPresenceConfidence: config.minHandPresenceConfidence ?? 0.5,
    minTrackingConfidence: config.minTrackingConfidence ?? 0.5,
  };
  const modelAssetPath = config.modelAssetPath ?? HAND_MODEL_URL;
  try {
    const landmarker = await HandLandmarker.createFromOptions(vision, {
      ...common,
      baseOptions: { modelAssetPath, delegate: "GPU" },
    });
    return { landmarker, delegate: "GPU" };
  } catch (gpuError) {
    console.warn("MediaPipe GPU delegate lỗi, chuyển sang CPU", gpuError);
    const landmarker = await HandLandmarker.createFromOptions(vision, {
      ...common,
      baseOptions: { modelAssetPath, delegate: "CPU" },
    });
    return { landmarker, delegate: "CPU" };
  }
}


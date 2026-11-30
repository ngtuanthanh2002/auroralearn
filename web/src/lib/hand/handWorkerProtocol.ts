/** Tin nhắn giữa luồng chính và Web Worker chạy MediaPipe Hand Landmarker. */

export interface WorkerLandmark {
  x: number;
  y: number;
  z: number;
}

export interface WorkerHandResult {
  /** Mỗi bàn tay 21 landmark, toạ độ ảnh chuẩn hoá. */
  landmarks: WorkerLandmark[][];
  /** Nhãn tay model trả về, cùng thứ tự với `landmarks`. */
  handedness: { categoryName: string; score: number }[];
}

export type HandWorkerRequest =
  | { type: "init"; wasmBase: string; modelUrl: string; numHands: number; minConfidence: number }
  | { type: "frame"; bitmap: ImageBitmap; timestamp: number }
  | { type: "close" };

export type HandWorkerResponse =
  | { type: "ready"; delegate: "GPU" | "CPU" }
  | { type: "result"; timestamp: number; detectMs: number; result: WorkerHandResult }
  | { type: "error"; message: string };

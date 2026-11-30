/**
 * Hằng số của nhận diện tay, tách khỏi `handTracker.ts` để trang Học bài / Chơi tự do KHÔNG phải tải thư viện
 * `@mediapipe/tasks-vision` (khoảng 154 KB JS) khi người dùng chưa bật camera. Thư viện chỉ được nạp trong Web Worker,
 * hoặc bằng `import()` khi phải lui về luồng chính.
 */

/** URL model chính thức (trang MediaPipe Hand Landmarker). */
export const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task";

/** Thư mục wasm tự host (scripts/copy-mediapipe-wasm.mjs). */
export const MEDIAPIPE_WASM_BASE = "/mediapipe/wasm";

/**
 * Các cặp điểm nối khung xương bàn tay, chép nguyên văn `HandLandmarker.HAND_CONNECTIONS` của @mediapipe/tasks-vision
 * (test `handConstants.test.ts` so khớp với thư viện, đổi phiên bản thư viện mà lệch là test báo).
 */
export const HAND_CONNECTIONS: readonly { start: number; end: number }[] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
].map(([start, end]) => ({ start, end }));

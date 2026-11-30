/**
 * Tải mẫu âm (mp3) với HẠN GIỜ, THỬ LẠI và GIỚI HẠN SỐ REQUEST CÙNG LÚC.
 *
 * Vì sao tự tải thay vì để `Tone.Sampler` tự tải (đo bằng Chrome thật trên production 2026-09-20):
 * - `Tone.loaded()` chờ MỌI buffer đang tải của cả ứng dụng, còn `fetch` thì KHÔNG có hạn giờ. Chỉ cần MỘT
 *   trong 30 file mp3 bị treo (mạng di động hay bị vậy: không lỗi, cũng không xong) là promise không bao giờ
 *   xong, nút "Bắt đầu" kẹt ở chữ "Đang tải âm thanh..." vĩnh viễn. Tái hiện: treo `Fs4.mp3` thì sau 60 giây
 *   nút vẫn kẹt, bấm lại cũng vô ích. Đúng ảnh khách gửi 2026-09-20.
 * - Trang vừa gọi `prefetchPianoSamples` vừa để Tone tải lần nữa: đo được 60 request cho 30 file.
 *
 * Bộ nhớ đệm ở đây giữ ArrayBuffer THÔ: tải trước lúc mở trang (chưa có AudioContext), giải mã sau khi người
 * dùng chạm màn hình. `decodeAudioData` tách rời (detach) ArrayBuffer nên mỗi buffer chỉ được giải mã một lần,
 * lấy ra là xóa khỏi bộ đệm.
 */

/** Số request mẫu âm chạy cùng lúc; phần còn lại xếp hàng để không tranh băng thông với dữ liệu bài. */
const MAX_PARALLEL = 6;
/**
 * Hạn giờ TREO cho một lần tải: bấm giờ lại mỗi khi nhận thêm byte. Không dùng hạn giờ tổng vì trên mạng di động
 * yếu một file 78 KB có thể mất chục giây một cách bình thường - hủy nó chỉ tổ tải lại từ đầu.
 */
export const SAMPLE_TIMEOUT_MS = 8_000;
/** Số lần thử lại sau lần đầu thất bại. */
export const SAMPLE_RETRIES = 1;

export interface SampleRequest {
  /** Tên nốt theo cách viết của Tone (ví dụ `C4`, `D#4`). */
  note: string;
  midi: number;
  /** Tên file trong thư mục mẫu âm. */
  file: string;
}

export interface SampleLoaderDeps {
  /** Tải nội dung file; phải tôn trọng `signal`, và gọi `onProgress` mỗi lần nhận thêm byte để lùi hạn giờ treo. */
  fetchBuffer: (url: string, signal: AbortSignal, onProgress: () => void) => Promise<ArrayBuffer>;
  decode: (data: ArrayBuffer) => Promise<AudioBuffer>;
}

export interface LoadLimits {
  timeoutMs?: number;
  retries?: number;
  concurrency?: number;
}

let active = 0;
const queue: (() => void)[] = [];

/** Chạy `fn` khi còn chỗ trong hạn mức request song song. */
async function withSlot<T>(limit: number, fn: () => Promise<T>): Promise<T> {
  if (active >= limit) await new Promise<void>((resolve) => queue.push(resolve));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    queue.shift()?.();
  }
}

/** Chỉ dùng cho test: trả hàng đợi về trạng thái ban đầu. */
export function resetSampleQueue(): void {
  active = 0;
  queue.length = 0;
}

/** Đọc theo từng mẩu để phân biệt "mạng chậm" (vẫn có byte về) với "treo" (im lặng hoàn toàn). */
export async function fetchArrayBuffer(url: string, signal: AbortSignal, onProgress: () => void): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal, cache: "force-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  onProgress();
  if (!res.body) return res.arrayBuffer();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
    onProgress();
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out.buffer;
}

/** Một lần tải, tự hủy khi KHÔNG nhận thêm byte nào trong `stallMs` (fetch không có hạn giờ sẵn). */
async function fetchOnce(url: string, deps: SampleLoaderDeps, stallMs: number): Promise<ArrayBuffer> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const arm = () => {
    timer = setTimeout(() => controller.abort(new Error(`không nhận được dữ liệu trong ${stallMs} ms`)), stallMs);
  };
  const bump = () => {
    clearTimeout(timer);
    arm();
  };
  arm();
  try {
    return await deps.fetchBuffer(url, controller.signal, bump);
  } finally {
    clearTimeout(timer!);
  }
}

const rawCache = new Map<string, Promise<ArrayBuffer>>();

/**
 * Tải file (có thử lại) và nhớ kết quả theo url, để lần tải trước lúc mở trang và lần dùng thật chỉ tốn MỘT request.
 * Thất bại thì bỏ khỏi bộ nhớ đệm để lần sau còn thử lại được.
 */
export function fetchSampleData(url: string, deps: SampleLoaderDeps, limits: LoadLimits = {}): Promise<ArrayBuffer> {
  const hit = rawCache.get(url);
  if (hit) return hit;
  const timeoutMs = limits.timeoutMs ?? SAMPLE_TIMEOUT_MS;
  const retries = limits.retries ?? SAMPLE_RETRIES;
  const concurrency = limits.concurrency ?? MAX_PARALLEL;
  const attempt = async (): Promise<ArrayBuffer> => {
    let lastErr: unknown;
    for (let i = 0; i <= retries; i++) {
      try {
        return await withSlot(concurrency, () => fetchOnce(url, deps, timeoutMs));
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  };
  const promise = attempt();
  rawCache.set(url, promise);
  promise.catch(() => {
    if (rawCache.get(url) === promise) rawCache.delete(url);
  });
  return promise;
}

/** Chỉ dùng cho test. */
export function clearSampleCache(): void {
  rawCache.clear();
}

/**
 * Tải và giải mã một danh sách mẫu âm. KHÔNG BAO GIỜ ném lỗi: file nào hỏng thì bỏ qua file đó, `onOne` được
 * gọi ngay khi từng file xong để người gọi dùng được mẫu âm sớm (Tone.Sampler tự dịch cao độ cho nốt còn thiếu).
 */
export async function loadSamples(
  items: readonly SampleRequest[],
  baseUrl: string,
  deps: SampleLoaderDeps,
  limits: LoadLimits = {},
  onOne?: (item: SampleRequest, buffer: AudioBuffer | null, error?: unknown) => void,
): Promise<{ loaded: number; failed: number }> {
  let loaded = 0;
  let failed = 0;
  await Promise.all(
    items.map(async (item) => {
      const url = `${baseUrl}${item.file}`;
      try {
        const data = await fetchSampleData(url, deps, limits);
        // Lấy ra là xóa: decodeAudioData tách rời ArrayBuffer, giải mã lần hai sẽ lỗi.
        rawCache.delete(url);
        const buffer = await deps.decode(data);
        loaded++;
        onOne?.(item, buffer);
      } catch (err) {
        failed++;
        onOne?.(item, null, err);
      }
    }),
  );
  return { loaded, failed };
}

/** Chờ `promise` tối đa `ms`; quá hạn thì trả `false` và promise vẫn chạy tiếp ở nền. */
export function raceDeadline(promise: Promise<unknown>, ms: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    promise.then(
      () => {
        clearTimeout(timer);
        resolve(true);
      },
      () => {
        clearTimeout(timer);
        resolve(true);
      },
    );
  });
}

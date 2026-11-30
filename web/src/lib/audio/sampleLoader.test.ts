import { afterEach, describe, expect, test, vi } from "vitest";
import {
  clearSampleCache,
  fetchSampleData,
  loadSamples,
  raceDeadline,
  resetSampleQueue,
  type SampleLoaderDeps,
  type SampleRequest,
} from "./sampleLoader";

const item = (note: string, midi: number, file: string): SampleRequest => ({ note, midi, file });

/** AudioBuffer giả: test chạy ở Node, chỉ cần một đối tượng khác null. */
const fakeBuffer = () => ({} as AudioBuffer);

function deps(over: Partial<SampleLoaderDeps> = {}): SampleLoaderDeps {
  return {
    fetchBuffer: async () => new ArrayBuffer(8),
    decode: async () => fakeBuffer(),
    ...over,
  };
}

afterEach(() => {
  clearSampleCache();
  resetSampleQueue();
  vi.useRealTimers();
});

describe("tải mẫu âm không bao giờ treo", () => {
  test("file treo (không lỗi, không xong) bị hủy theo hạn giờ, các file khác vẫn xong", async () => {
    // Đúng cảnh khách gặp 2026-09-20: một mp3 treo làm cả promise không bao giờ kết thúc.
    const d = deps({
      fetchBuffer: (url, signal) =>
        url.endsWith("treo.mp3")
          ? new Promise((_res, rej) => signal.addEventListener("abort", () => rej(new Error("aborted"))))
          : Promise.resolve(new ArrayBuffer(8)),
    });
    const res = await loadSamples(
      [item("C4", 60, "treo.mp3"), item("A4", 69, "A4.mp3")],
      "/audio/",
      d,
      { timeoutMs: 20, retries: 1 },
    );
    expect(res).toEqual({ loaded: 1, failed: 1 });
  });

  test("tải chậm nhưng vẫn có byte về thì KHÔNG bị hủy", async () => {
    // Hạn giờ tính theo lúc im lặng, không theo tổng thời gian: mạng di động yếu vẫn tải xong.
    const d = deps({
      fetchBuffer: async (_url, _signal, onProgress) => {
        for (let i = 0; i < 6; i++) {
          await new Promise((r) => setTimeout(r, 15));
          onProgress();
        }
        return new ArrayBuffer(8);
      },
    });
    const res = await loadSamples([item("C4", 60, "C4.mp3")], "/audio/", d, { timeoutMs: 30, retries: 0 });
    expect(res).toEqual({ loaded: 1, failed: 0 });
  });

  test("thử lại một lần: lần đầu lỗi, lần sau được", async () => {
    let calls = 0;
    const d = deps({
      fetchBuffer: async () => {
        calls++;
        if (calls === 1) throw new Error("mạng rớt");
        return new ArrayBuffer(8);
      },
    });
    const res = await loadSamples([item("C4", 60, "C4.mp3")], "/audio/", d, { timeoutMs: 50, retries: 1 });
    expect(res).toEqual({ loaded: 1, failed: 0 });
    expect(calls).toBe(2);
  });

  test("onOne được gọi ngay khi từng file xong, không chờ cả đợt", async () => {
    const seen: string[] = [];
    const d = deps({
      fetchBuffer: async (url) => {
        if (url.endsWith("cham.mp3")) await new Promise((r) => setTimeout(r, 30));
        return new ArrayBuffer(8);
      },
    });
    await loadSamples([item("C4", 60, "cham.mp3"), item("A4", 69, "A4.mp3")], "/audio/", d, {}, (it) => seen.push(it.note));
    expect(seen).toEqual(["A4", "C4"]);
  });
});

describe("bộ nhớ đệm theo url", () => {
  test("tải trước rồi dùng thật chỉ tốn MỘT request", async () => {
    let calls = 0;
    const d = deps({
      fetchBuffer: async () => {
        calls++;
        return new ArrayBuffer(8);
      },
    });
    void fetchSampleData("/audio/C4.mp3", d).catch(() => {});
    const res = await loadSamples([item("C4", 60, "C4.mp3")], "/audio/", d);
    expect(res.loaded).toBe(1);
    expect(calls).toBe(1);
  });

  test("tải hỏng thì bỏ khỏi bộ đệm để lần sau còn thử lại", async () => {
    let calls = 0;
    const d = deps({
      fetchBuffer: async () => {
        calls++;
        if (calls <= 2) throw new Error("hỏng");
        return new ArrayBuffer(8);
      },
    });
    await expect(fetchSampleData("/audio/C4.mp3", d, { retries: 1 })).rejects.toThrow();
    await expect(fetchSampleData("/audio/C4.mp3", d, { retries: 1 })).resolves.toBeInstanceOf(ArrayBuffer);
    expect(calls).toBe(3);
  });
});

describe("giới hạn số request cùng lúc", () => {
  test("không quá N request chạy song song", async () => {
    let now = 0;
    let peak = 0;
    const d = deps({
      fetchBuffer: async () => {
        now++;
        peak = Math.max(peak, now);
        await new Promise((r) => setTimeout(r, 5));
        now--;
        return new ArrayBuffer(8);
      },
    });
    const items = Array.from({ length: 12 }, (_, i) => item(`C${i}`, 60 + i, `C${i}.mp3`));
    await loadSamples(items, "/audio/", d, { concurrency: 3 });
    expect(peak).toBeLessThanOrEqual(3);
  });
});

describe("raceDeadline", () => {
  test("quá hạn trả false, promise vẫn chạy tiếp", async () => {
    let done = false;
    const slow = new Promise<void>((r) => setTimeout(() => ((done = true), r()), 40));
    expect(await raceDeadline(slow, 5)).toBe(false);
    await slow;
    expect(done).toBe(true);
  });

  test("promise lỗi vẫn coi là đã kết thúc", async () => {
    expect(await raceDeadline(Promise.reject(new Error("x")), 50)).toBe(true);
  });
});

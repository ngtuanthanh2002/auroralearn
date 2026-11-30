// Đo độ mượt luồng chính khi bật camera: khoảng cách giữa các requestAnimationFrame + long task.
// Dùng: BROWSER_EXE=... node jank-test.js <baseUrl> <video> [giây]
const { chromium } = require("playwright");
const path = require("path");

const [baseUrl, video, secArg] = process.argv.slice(2);
const seconds = Number(secArg || 15);

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXE,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${path.resolve(video)}`,
      "--enable-unsafe-swiftshader",
    ],
  });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, permissions: ["camera"] });
  await context.addInitScript(() => {
    window.__PIANOAI_HAND_RECORD__ = [];
  });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle", timeout: 90000 });
  await page.getByRole("button", { name: /camera/i }).first().click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForFunction(() => window.__PIANOAI_HAND_RECORD__.length > 30, null, { timeout: 90000 });

  const res = await page.evaluate(async (ms) => {
    const gaps = [];
    const longTasks = [];
    const obs = new PerformanceObserver((list) => list.getEntries().forEach((e) => longTasks.push(e.duration)));
    try {
      obs.observe({ type: "longtask", buffered: false });
    } catch {}
    const frames0 = window.__PIANOAI_HAND_RECORD__.length;
    await new Promise((resolve) => {
      let last = performance.now();
      const end = last + ms;
      const tick = (now) => {
        gaps.push(now - last);
        last = now;
        if (now < end) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    obs.disconnect();
    const detect = window.__PIANOAI_HAND_RECORD__.slice(frames0).map((f) => f.detectMs).filter((x) => typeof x === "number");
    const pct = (a, p) => {
      const s = [...a].sort((x, y) => x - y);
      return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] * 10) / 10 : null;
    };
    return {
      rafFrames: gaps.length,
      rafFps: Math.round((gaps.length / ms) * 1000 * 10) / 10,
      gapP50: pct(gaps, 50),
      gapP90: pct(gaps, 90),
      gapP99: pct(gaps, 99),
      gapsOver50ms: gaps.filter((g) => g > 50).length,
      longTaskCount: longTasks.length,
      longTaskTotalMs: Math.round(longTasks.reduce((a, b) => a + b, 0)),
      detections: detect.length,
      detectP50: pct(detect, 50),
    };
  }, seconds * 1000);
  console.log(JSON.stringify(res));
  await browser.close();
})().catch((e) => {
  console.error("JANK ERROR:", e);
  process.exit(1);
});

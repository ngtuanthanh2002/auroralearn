// E2E: trang học bài có camera, nốt camera nhận được đưa vào chấm điểm.
// Dùng: BROWSER_EXE=... node learn-camera-test.js <baseUrl> <video> <tên-ảnh>
const { chromium } = require("playwright");
const path = require("path");

const [baseUrl, video, shotName = "learn"] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXE,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${path.resolve(video)}`,
      "--enable-unsafe-swiftshader",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1100 }, permissions: ["camera"] });
  await context.addInitScript(() => {
    window.__PIANOAI_HAND_RECORD__ = [];
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`${baseUrl}/learn/demo-ode-to-joy`, { waitUntil: "networkidle", timeout: 90000 });
  await page.getByRole("button", { name: "Chấm điểm" }).click();
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForFunction(() => window.__PIANOAI_HAND_RECORD__.length > 20, null, { timeout: 90000 });
  // Từ 20.09.26 có hai nút Bắt đầu: trên thanh công cụ và ngay giữa vùng nốt rơi (khách không thấy nút khi đã cuộn xuống).
  await page.getByRole("button", { name: "Bắt đầu" }).first().click();

  const samples = [];
  for (let i = 0; i < 25; i++) {
    await page.waitForTimeout(1000);
    samples.push(
      await page.evaluate(() => ({
        hands: document.querySelector('[data-testid="camera-hand-status"]')?.textContent ?? null,
        lastPress: document.querySelector('[data-testid="camera-last-press"]')?.textContent ?? null,
        activeKeys: document.querySelectorAll('.piano-key[data-active="true"]').length,
        frames: window.__PIANOAI_HAND_RECORD__.length,
      })),
    );
  }
  await page.screenshot({ path: `${shotName}.png`, fullPage: true });
  const pressesSeen = new Set(samples.map((s) => s.lastPress).filter(Boolean));
  console.log(samples.map((s, i) => `${i + 1}s ${JSON.stringify(s)}`).join("\n"));
  console.log(`distinct camera press labels=${pressesSeen.size}; page errors=${errors.length} ${errors.slice(0, 3).join(" | ")}`);
  await browser.close();
})().catch((e) => {
  console.error("LEARN E2E ERROR:", e);
  process.exit(1);
});

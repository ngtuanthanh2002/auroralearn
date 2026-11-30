// E2E: mở /play với camera giả (file y4m), bật camera, đo trạng thái nhận diện tay trong ~25 s.
// Dùng: node camera-test.js <baseUrl> <file.y4m> <tên-ảnh-chụp>
const { chromium } = require("playwright");
const path = require("path");

const [baseUrl, y4m, shotName = "shot"] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({
    headless: true,
    // Playwright 1.63 cần Chromium bản 1243 (máy chưa có) → dùng trình duyệt cài sẵn qua biến BROWSER_EXE.
    executablePath: process.env.BROWSER_EXE,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${path.resolve(y4m)}`,
      "--enable-unsafe-swiftshader",
    ],
  });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, permissions: ["camera", "microphone"] });
  const page = await context.newPage();
  const logs = [];
  page.on("console", (m) => logs.push(`[console.${m.type()}] ${m.text()}`));
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
  page.on("requestfailed", (r) => logs.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => {
    const u = r.url();
    if (u.includes("mediapipe") || u.includes("hand_landmarker") || r.status() >= 400) logs.push(`[response] ${r.status()} ${u}`);
  });

  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle", timeout: 60000 });
  // Nút mở khung camera ở thanh công cụ trang Chơi tự do, rồi nút "Bật camera" trong CameraPanel.
  const toolbarBtn = page.getByRole("button", { name: /camera/i }).first();
  await toolbarBtn.click();
  await page.getByRole("button", { name: "Bật camera" }).click();

  const samples = [];
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(1000);
    const status = await page.evaluate(() => {
      const spans = [...document.querySelectorAll("span, p")].map((e) => e.textContent || "");
      const cam = spans.find((t) => /khung hình\/giây|tay\b|Chưa thấy tay|Đã thấy/.test(t)) || "";
      const hover = document.querySelectorAll('.piano-key[data-hover="true"]').length;
      const active = document.querySelectorAll('.piano-key[data-active="true"]').length;
      return { cam: cam.slice(0, 120), hover, active };
    });
    samples.push(`${i + 1}s: ${JSON.stringify(status)}`);
  }
  await page.screenshot({ path: `${shotName}.png`, fullPage: true });
  console.log(samples.join("\n"));
  console.log("---- logs ----");
  console.log(logs.filter((l, i, a) => a.indexOf(l) === i).slice(0, 60).join("\n"));
  await browser.close();
})().catch((e) => {
  console.error("E2E ERROR:", e);
  process.exit(1);
});

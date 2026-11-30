// Ghi dữ liệu đo độ chính xác camera trên video PianoVAM (góc quay từ trên, có 4 góc bàn phím trong metadata).
// Dùng: BROWSER_EXE=... node accuracy-record.js <baseUrl> <video.y4m> <cornersJson> <out.json> <giây>
// cornersJson: [[x,y] LT, RT, RB, LB] theo pixel ảnh gốc 1920x1080 (lấy từ metadata.json của PianoVAM).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const [baseUrl, video, cornersArg, out, secArg] = process.argv.slice(2);
const seconds = Number(secArg || 45);
const [LT, RT, RB, LB] = JSON.parse(cornersArg);
// Hook nhận góc theo toạ độ HIỂN THỊ (lật gương): x_display = 1 - x_image. Thứ tự: trong-trái (nốt thấp, phía phím đen),
// trong-phải, ngoài-phải, ngoài-trái. Camera PianoVAM nhìn từ trên: nốt thấp bên trái ảnh, phím đen phía trên ảnh.
const norm = ([x, y]) => ({ x: 1 - x / 1920, y: y / 1080 });
const corners = [norm(LT), norm(RT), norm(RB), norm(LB)];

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
  await context.addInitScript((c) => {
    window.__PIANOAI_HAND_RECORD__ = [];
    // Chế độ "Đàn thật" dùng 4 góc hiệu chỉnh; đánh giá phát hiện nhấn được mô phỏng ngoài trình duyệt từ landmark thô.
    window.localStorage.setItem("pianoai.camera.corners.attribute", JSON.stringify(c));
  }, corners);
  const page = await context.newPage();
  const notes = [];
  await page.exposeFunction("__pianoaiNote", (n) => notes.push(n));
  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle", timeout: 90000 });
  await page.getByRole("button", { name: "88 phím" }).click();
  await page.getByRole("button", { name: /camera/i }).first().click();
  await page.getByRole("button", { name: /Đàn thật/ }).click();
  const clickedAt = Date.now();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForFunction(() => window.__PIANOAI_HAND_RECORD__.length > 0, null, { timeout: 90000 });
  const firstFrameMs = Date.now() - clickedAt;
  await page.waitForTimeout(seconds * 1000);
  const frames = await page.evaluate(() => window.__PIANOAI_HAND_RECORD__);
  const worker = await page.evaluate(() => document.body.innerText.includes("khung hình/giây"));
  fs.writeFileSync(out, JSON.stringify({ firstFrameMs, seconds, frames }));
  console.log(`frames=${frames.length} firstFrameMs=${firstFrameMs} statusShown=${worker} -> ${out}`);
  await browser.close();
})().catch((e) => {
  console.error("ACCURACY RECORD ERROR:", e);
  process.exit(1);
});

// Ghi lại các nốt mà đường "Micro (đơn âm)" của web nhận được khi cho Chrome nghe một file WAV làm micro giả.
// Dùng đúng mã chạy thật trong trình duyệt (pitchy + InputBus), không mô phỏng lại thuật toán.
//
// Dùng: BROWSER_EXE=... node mic-record.js <baseUrl> <file.wav> <file-ket-qua.json> [soGiay]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const [baseUrl, wavPath, outPath, secondsArg, optsJson] = process.argv.slice(2);
const seconds = Number(secondsArg || 32);
// Tham số dò của bộ nhận cao độ, ví dụ '{"minClarity":0.95,"stableFrames":5}'
const micOpts = optsJson ? JSON.parse(optsJson) : null;

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXE,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${path.resolve(wavPath)}`,
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ["microphone"] });
  // Mảng ghi nốt phải tồn tại TRƯỚC khi trang chạy (InputBus kiểm tra khi phát sự kiện).
  await context.addInitScript((opts) => {
    window.__PIANOAI_NOTE_LOG__ = [];
    if (opts) window.__PIANOAI_MIC_OPTS__ = opts;
  }, micOpts);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle", timeout: 90000 });
  // Bấm nút micro: mốc thời gian t0 lấy ngay sau khi kết nối xong (file giả bắt đầu phát từ đầu khi mở luồng).
  await page.getByRole("button", { name: /micro/i }).first().click();
  await page.waitForFunction(() => document.body.innerText.includes("Micro đang bật") || true, null, { timeout: 5000 }).catch(() => {});
  const t0 = await page.evaluate(() => performance.now() / 1000);

  await page.waitForTimeout(seconds * 1000);

  const log = await page.evaluate(() => window.__PIANOAI_NOTE_LOG__ || []);
  const detected = log
    .filter((e) => e.source === "mic" && e.type === "noteon")
    .map((e) => ({ midi: e.midi, time: Number((e.time - 0).toFixed(4)) }));
  fs.writeFileSync(
    outPath,
    JSON.stringify({ wav: path.basename(wavPath), t0, seconds, micOpts, detected, errors: [...new Set(errors)].slice(0, 5) }, null, 1),
    "utf8",
  );
  console.log(`${path.basename(wavPath)}: nhận ${detected.length} nốt trong ${seconds}s, lỗi JS: ${errors.length}`);
  await browser.close();
})().catch((e) => {
  console.error("LOI:", e.message);
  process.exit(1);
});

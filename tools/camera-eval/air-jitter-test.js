// Đo "loạn" của chế độ Trên không (khách báo 2026-09-19 đợt 4: "đưa tay lên 1 lát nó cũng loạn").
//
// Camera giả phát một bản ghi có tay thật cử động liên tục, trang /play chạy chế độ Trên không, script đọc nhật ký sự
// kiện nốt của chính sản phẩm (InputBus ghi vào window.__PIANOAI_NOTE_LOG__ khi mảng này tồn tại) rồi đếm:
//   - tổng số nốt camera phát ra;
//   - nốt RẤT NGẮN (< 0,15 s): dấu hiệu đầu ngón rung qua lại quanh vạch nhấn chứ không phải cú nhấn thật;
//   - lần nhấn LẶP NHANH (cùng phím, cách lần nhấn trước < 0,3 s): cùng một ngón bật tắt liên tục.
// Hai số sau càng nhỏ càng đỡ loạn. Chạy cùng video trên bản cũ (production) và bản mới để so.
//
// Đặt ZONE_PARAMS='{"enterMargin":0.06,...}' để quét ngưỡng nhấn (chỉ bản mới hiểu biến này).
// Dùng: BROWSER_EXE=... node air-jitter-test.js <baseUrl> <video.y4m> [giây] [tất-cả-ngón|mặc-định]
const { chromium } = require("playwright");

const [baseUrl, video, seconds = "25", fingerMode = "tat-ca"] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXE,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${video}`,
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["camera"] });
  const zoneParams = process.env.ZONE_PARAMS ? JSON.parse(process.env.ZONE_PARAMS) : null;
  await context.addInitScript((zp) => {
    window.__PIANOAI_NOTE_LOG__ = [];
    if (zp) window.__PIANOAI_ZONE_PARAMS__ = zp;
  }, zoneParams);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle", timeout: 120000 });
  await page.getByRole("button", { name: "Camera nhận ngón tay" }).click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForTimeout(6000); // chờ tải wasm + model

  // Bản mới có ô chọn ngón; chọn "Cả 5 ngón" để so đúng với bản cũ (bản cũ luôn dùng cả 5 ngón).
  let fingerSet = "khong-co-o-chon";
  const all = page.getByRole("button", { name: "Cả 5 ngón", exact: true });
  if (fingerMode === "tat-ca" && (await all.count()) > 0) {
    await all.click();
    fingerSet = "ca-5-ngon";
  } else if ((await all.count()) > 0) {
    fingerSet = await page.locator('[data-testid="camera-finger-set"] button[aria-pressed="true"]').innerText();
  }

  await page.evaluate(() => {
    window.__PIANOAI_NOTE_LOG__.length = 0;
  });
  await page.waitForTimeout(Number(seconds) * 1000);

  const stats = await page.evaluate(() => {
    const log = window.__PIANOAI_NOTE_LOG__.filter((e) => e.source === "camera");
    const ons = log.filter((e) => e.type === "noteon");
    const durations = [];
    const open = new Map();
    for (const e of log) {
      if (e.type === "noteon") open.set(e.midi, e.time);
      else if (open.has(e.midi)) {
        durations.push(e.time - open.get(e.midi));
        open.delete(e.midi);
      }
    }
    const lastOn = new Map();
    let repeats = 0;
    for (const e of ons) {
      const prev = lastOn.get(e.midi);
      if (prev !== undefined && e.time - prev < 0.3) repeats++;
      lastOn.set(e.midi, e.time);
    }
    const fps = document.body.innerText.match(/(\d+) khung hình\/giây/);
    return {
      notes: ons.length,
      short: durations.filter((d) => d < 0.15).length,
      repeats,
      medianDuration: durations.length ? Number(durations.sort((a, b) => a - b)[Math.floor(durations.length / 2)].toFixed(3)) : null,
      fps: fps ? Number(fps[1]) : null,
    };
  });

  console.log(JSON.stringify({ baseUrl, video, seconds: Number(seconds), fingerSet, zoneParams, ...stats, jsErrors: errors.length }));
  await browser.close();
})().catch((e) => {
  console.error("AIR JITTER ERROR:", e);
  process.exit(1);
});

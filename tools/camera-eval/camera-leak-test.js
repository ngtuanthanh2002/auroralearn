// E2E: bật camera rồi tắt NGAY khi trình duyệt còn đang mở thiết bị (getUserMedia chưa trả về).
// Trước 2026-09-21: luồng video trả về sau khi đã dọn dẹp không bao giờ được dừng -> đèn camera sáng mãi.
// Dùng: BROWSER_EXE=<chrome.exe> node camera-leak-test.js <baseUrl>
const { chromium } = require("playwright");

const [baseUrl = "http://localhost:3000"] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXE,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, permissions: ["camera", "microphone"] });
  const page = await context.newPage();
  // Làm chậm getUserMedia 1,5 s và giữ lại mọi luồng đã cấp để kiểm tra sau.
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    const orig = md.getUserMedia.bind(md);
    window.__streams = [];
    md.getUserMedia = async (c) => {
      const s = await orig(c);
      window.__streams.push(s);
      await new Promise((r) => setTimeout(r, 1500));
      return s;
    };
  });
  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle" });
  // Nút mở khung camera ở thanh công cụ, rồi nút "Bật camera" trong CameraPanel (như camera-test.js).
  await page.getByRole("button", { name: /camera/i }).first().click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Tắt camera" }).first().click();
  await page.waitForTimeout(3000);
  const states = await page.evaluate(() => window.__streams.map((s) => s.getTracks().map((t) => t.readyState)));
  const live = states.flat().filter((s) => s === "live").length;
  console.log(JSON.stringify({ streams: states.length, tracks: states, live }));
  console.log(live === 0 ? "OK: không còn luồng camera nào đang mở" : "LOI: camera vẫn mở sau khi đã tắt");
  await browser.close();
  process.exit(live === 0 ? 0 : 1);
})();

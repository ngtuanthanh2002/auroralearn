// E2E khung vàng kéo được, mặc định phím trắng, hiệu chỉnh ngón cái (khách 2026-11-22: "để cùi chỏ lên bàn rồi giơ tay
// lên chơi cho đỡ mỏi"; "để hết cả bàn phím lên, 3 nốt cần bấm in đậm, phím vừa ngón"; "ngón cái lùn hơn nên không nhận").
// Camera giả của Chrome (hình mẫu, KHÔNG có bàn tay) đủ để kiểm giao diện kéo khung và luồng hiệu chỉnh; phần nhận tay
// có test đơn vị (zonePress.test.ts) và replay riêng.
// Kiểm: mặc định "Phím trắng"; lời nhắc kéo vạch hiện; kéo vạch xuống thì khung lưu đúng và lời nhắc tắt; kéo trong khung
// dời cả khung; tải lại vẫn giữ; "Đặt lại khung" về mặc định; nút hiệu chỉnh ngón cái chạy 2 giây rồi báo chưa đo được
// (không có tay). Không lỗi JavaScript.
// Dùng: BROWSER_EXE=... node air-frame-test.js <baseUrl>
const { chromium } = require("playwright");
const [baseUrl = "http://localhost:3000"] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXE,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["camera"] });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let pass = 0;
  let total = 0;
  const check = (name, ok, detail = "") => {
    total++;
    if (ok) pass++;
    console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? " | " + detail : ""}`);
  };
  const corners = () => page.evaluate(() => JSON.parse(localStorage.getItem("pianoai.camera.corners.air") || "null"));

  await page.goto(`${baseUrl}/co-ban`, { waitUntil: "networkidle", timeout: 120000 });
  // Xóa lựa chọn đã lưu MỘT LẦN (không dùng addInitScript: nó chạy lại lúc reload và xóa mất khung vừa kéo).
  await page.evaluate(() => {
    for (const k of ["pianoai.camera.keys", "pianoai.camera.corners.air", "pianoai.camera.frameDragged", "pianoai.camera.thumbOffset"]) localStorage.removeItem(k);
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Tập với camera" }).click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForSelector('[data-testid="camera-hand-status"]', { timeout: 90000 });

  const pressedSet = await page.locator('[data-testid="camera-key-set"] button[aria-pressed="true"]').innerText();
  check("mặc định Phím trắng (không còn 3 làn to)", pressedSet.trim() === "Phím trắng", pressedSet);
  check("lời nhắc kéo vạch hiện", (await page.locator('[data-testid="camera-drag-hint"]').count()) === 1);
  check("chưa kéo thì chưa lưu khung", (await corners()) === null);

  const stage = page.locator('[data-testid="camera-stage"]');
  const box = await stage.boundingBox();
  const at = (fx, fy) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy });

  // Kéo vạch (mặc định y = 0,6) xuống 0,75
  let p = at(0.5, 0.6);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(p.x, box.y + box.height * (0.6 + (0.15 * i) / 10));
  await page.mouse.up();
  await page.waitForTimeout(300);
  let c = await corners();
  check("kéo vạch xuống: vạch ở 0,75, đáy giữ 0,95", c && Math.abs(c[0].y - 0.75) < 0.01 && Math.abs(c[2].y - 0.95) < 0.001, JSON.stringify(c));
  check("lời nhắc kéo vạch tắt sau khi kéo", (await page.locator('[data-testid="camera-drag-hint"]').count()) === 0);

  // Kéo trong khung lên trên 0,2: cả khung dời, kích thước giữ
  p = at(0.5, 0.85);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(p.x, p.y - box.height * (0.2 * i) / 10);
  await page.mouse.up();
  await page.waitForTimeout(300);
  c = await corners();
  check("kéo trong khung: vạch 0,55, đáy 0,75 (dời cả khung)", c && Math.abs(c[0].y - 0.55) < 0.01 && Math.abs(c[2].y - 0.75) < 0.01, JSON.stringify(c));

  // Tải lại: khung vẫn giữ
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Tập với camera" }).click();
  const c2 = await corners();
  check("tải lại vẫn giữ khung đã kéo", c2 && Math.abs(c2[0].y - 0.55) < 0.01, JSON.stringify(c2));
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForSelector('[data-testid="camera-hand-status"]', { timeout: 90000 });
  check("lời nhắc kéo vạch không hiện lại", (await page.locator('[data-testid="camera-drag-hint"]').count()) === 0);
  await page.getByRole("button", { name: "Đặt lại khung" }).click();
  await page.waitForTimeout(200);
  check("Đặt lại khung: xóa khung đã lưu", (await corners()) === null);

  // Hiệu chỉnh ngón cái: chạy 2 giây, không có tay thì báo chưa đo được
  const thumbBtn = page.getByRole("button", { name: /Hiệu chỉnh ngón cái/ });
  check("nút hiệu chỉnh ngón cái bật khi camera chạy", await thumbBtn.isEnabled());
  await thumbBtn.click();
  check("hiện hướng dẫn xòe tay trong lúc đo", (await page.locator('[data-testid="camera-thumb-cal"]').count()) === 1);
  await page.waitForSelector('[data-testid="camera-thumb-result"]', { timeout: 10000 });
  const result = await page.locator('[data-testid="camera-thumb-result"]').innerText();
  check("không có tay: báo chưa đo được", result.includes("Chưa đo được"), result);
  check("không lưu độ lệch khi chưa đo được", (await page.evaluate(() => localStorage.getItem("pianoai.camera.thumbOffset"))) === null);

  check("không lỗi JavaScript", errors.length === 0, errors.join(" | "));
  console.log(`\n${pass}/${total} OK`);
  await browser.close();
  process.exit(pass === total ? 0 : 1);
})();

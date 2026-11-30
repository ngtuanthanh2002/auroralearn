// E2E cho các thay đổi "dễ dùng với người mới" (khách báo 2026-09-29):
//   1. Trang Học bài bật camera: ô "Phím trên camera" mặc định "Chỉ nốt trong bài", đổi được sang "Phím trắng" / "Đủ phím đen".
//   2. Vào bài ở chế độ Chờ nốt: phím cần nhấn được vẽ lên VIDEO (đếm điểm ảnh màu gợi ý #17e0bc trên canvas camera).
//   3. Hợp âm một chạm: bản "Vừa", tay trái, bấm MỘT nốt của hợp âm đang chờ thì cả nhóm qua; tắt đi thì phải bấm đủ.
//   4. Trang Học cơ bản có nút "Tập với camera".
// Dùng: BROWSER_EXE=... node beginner-camera-test.js <baseUrl> <video.y4m> [thư-mục-ảnh]
const { chromium } = require("playwright");
const path = require("path");

const [baseUrl, video, shotDir = "."] = process.argv.slice(2);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

async function guidePixels(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("canvas.-scale-x-100");
    if (!canvas || !canvas.width) return -1;
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    // Viền gợi ý vẽ đặc (alpha 1) màu #17e0bc = (23, 224, 188).
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 200 && Math.abs(data[i] - 23) < 12 && Math.abs(data[i + 1] - 224) < 12 && Math.abs(data[i + 2] - 188) < 12) n++;
    }
    return n;
  });
}

const waitGroup = (page) => page.locator('[data-testid="learn-waiting"]').getAttribute("data-group");

async function pressKey(page, midi) {
  // Bàn phím chọn phím theo toạ độ (elementFromPoint) nên phải bấm chuột thật vào phần dưới phím (không trúng phím đen).
  const key = page.locator(`.piano-key[data-midi="${midi}"]`).first();
  await key.scrollIntoViewIfNeeded();
  const box = await key.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.88);
  await page.mouse.down();
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(300);
}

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
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["camera"] });
  await context.addInitScript(() => {
    window.__PIANOAI_HAND_RECORD__ = [];
    try {
      localStorage.removeItem("pianoai.camera.keys");
      localStorage.removeItem("pianoai.learn.chordAssist");
    } catch {}
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // --- 1 + 2: camera, bố cục phím, ô gợi ý trên video ---
  await page.goto(`${baseUrl}/learn/demo-ode-to-joy`, { waitUntil: "networkidle", timeout: 120000 });
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForFunction(() => window.__PIANOAI_HAND_RECORD__.length > 10, null, { timeout: 90000 });
  const keySet = page.locator('[data-testid="camera-key-set"]');
  const pressedSet = await keySet.locator('button[aria-pressed="true"]').innerText();
  check("mặc định Chỉ nốt trong bài", pressedSet.trim() === "Chỉ nốt trong bài", pressedSet);

  const before = await guidePixels(page);
  await page.getByRole("button", { name: "Bắt đầu" }).first().click();
  await page.waitForSelector('[data-testid="learn-waiting"]', { timeout: 30000 });
  // Phím gợi ý chỉ sáng khi bài chạy tới gần nhóm nốt đang chờ (còn 0,6 giây).
  await page.waitForSelector('.piano-key[data-guide="true"]', { timeout: 30000 });
  await page.waitForTimeout(800);
  const during = await guidePixels(page);
  check("ô gợi ý vẽ trên video khi đang chờ nốt", before === 0 && during > 200, `trước ${before} điểm ảnh, khi chờ ${during}`);
  await page.screenshot({ path: path.join(shotDir, "beginner-learn-song.png") });

  await keySet.getByRole("button", { name: "Phím trắng" }).click();
  await page.waitForTimeout(800);
  check("đổi sang Phím trắng", (await keySet.locator('button[aria-pressed="true"]').innerText()).trim() === "Phím trắng");
  await page.screenshot({ path: path.join(shotDir, "beginner-learn-white.png") });
  await keySet.getByRole("button", { name: "Đủ phím đen" }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(shotDir, "beginner-learn-full.png") });

  // --- 3: hợp âm một chạm ---
  for (const assist of [true, false]) {
    await page.goto(`${baseUrl}/learn/demo-ode-to-joy`, { waitUntil: "networkidle", timeout: 120000 });
    await page.getByRole("button", { name: "Vừa", exact: true }).click();
    await page.getByRole("button", { name: "Trái", exact: true }).click();
    const chip = page.getByRole("button", { name: "Hợp âm một chạm" });
    const on = (await chip.getAttribute("class")).includes("bg-brand");
    if (on !== assist) await chip.click();
    await page.getByRole("button", { name: "Bắt đầu" }).first().click();
    await page.waitForSelector('[data-testid="learn-waiting"]', { timeout: 30000 });
    await page.waitForSelector('.piano-key[data-guide="true"]', { timeout: 30000 });
    await page.waitForTimeout(300);
    const g0 = await waitGroup(page);
    const pending = await page.evaluate(() =>
      [...document.querySelectorAll('.piano-key[data-guide="true"]')].map((k) => Number(k.getAttribute("data-midi"))),
    );
    const text = await page.locator('[data-testid="learn-waiting"]').innerText();
    await pressKey(page, pending[0]);
    const g1 = await waitGroup(page).catch(() => null);
    if (assist) {
      check(
        "hợp âm một chạm: bấm 1 nốt là qua nhóm",
        pending.length >= 2 && g1 !== g0 && /nhấn 1 nốt bất kỳ/.test(text),
        `nhóm ${g0} -> ${g1}, ${pending.length} nốt chờ`,
      );
    } else {
      check("tắt hợp âm một chạm: bấm 1 nốt chưa qua nhóm", g1 === g0, `nhóm ${g0} -> ${g1}`);
      for (const m of pending.slice(1)) await pressKey(page, m);
      const g2 = await waitGroup(page).catch(() => null);
      check("tắt hợp âm một chạm: bấm đủ thì qua nhóm", g2 !== g0, `nhóm ${g0} -> ${g2}`);
    }
  }

  // --- 4: Học cơ bản ---
  await page.goto(`${baseUrl}/co-ban`, { waitUntil: "networkidle", timeout: 120000 });
  await page.getByRole("button", { name: "Tập với camera" }).click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForFunction(() => window.__PIANOAI_HAND_RECORD__.length > 10, null, { timeout: 90000 });
  await page.waitForTimeout(500);
  const coBanSet = await page.locator('[data-testid="camera-key-set"] button[aria-pressed="true"]').innerText();
  const coBanGuide = await guidePixels(page);
  check("Học cơ bản: camera có ô gợi ý", coBanSet.trim() === "Chỉ nốt trong bài" && coBanGuide > 200, `${coBanSet}, ${coBanGuide} điểm ảnh`);
  await page.screenshot({ path: path.join(shotDir, "beginner-coban.png") });

  check("không lỗi JavaScript", errors.length === 0, errors.join(" | "));
  console.log(`${results.filter((r) => r.ok).length}/${results.length} OK`);
  await browser.close();
})().catch((e) => {
  console.error("BEGINNER CAMERA ERROR:", e);
  process.exit(1);
});

// Chụp ảnh THẬT của sản phẩm để dùng làm ảnh minh họa trên trang chủ (thay ảnh do AI vẽ).
// Tạo tài khoản mới, nhập bài MIDI, chơi vài nốt để có dữ liệu, rồi chụp từng khu vực:
//   product-learn.png    khu vực nốt rơi + bàn phím khi đang chấm điểm
//   product-camera.png   khung camera (dùng video giả) đang nhận diện bàn tay
//   product-editor.png   trình sửa bài (piano-roll)
//   product-progress.png trang tiến độ sau khi có buổi tập
// Dùng: BROWSER_EXE=... node product-shots.js <baseUrl> <apiUrl> <file.mid> <thuMucRa> [file video giả]
const { chromium } = require("playwright");
const path = require("path");

const [baseUrl, apiUrl, midiPath, outDir, fakeVideo] = process.argv.slice(2);

const FAKE_MIDI = () => {
  const listeners = { input: null };
  const input = {
    id: "fake-1",
    name: "Aurora Fake MIDI",
    manufacturer: "test",
    state: "connected",
    set onmidimessage(fn) {
      listeners.input = fn;
    },
    get onmidimessage() {
      return listeners.input;
    },
  };
  const access = { inputs: new Map([["fake-1", input]]), outputs: new Map(), onstatechange: null, sysexEnabled: false };
  navigator.requestMIDIAccess = async () => access;
  window.__sendMidi = (status, note, velocity) => {
    if (listeners.input) listeners.input({ data: new Uint8Array([status, note, velocity]) });
  };
};

async function shot(locator, file) {
  // Header dính (sticky) che mất tiêu đề khi chụp theo phần tử -> tạm bỏ dính lúc chụp.
  await locator.page().addStyleTag({ content: "header{position:static !important}" });
  await locator.page().evaluate(() => window.scrollTo(0, 0));
  await locator.page().waitForTimeout(150);
  await locator.screenshot({ path: file });
  console.log("da chup", file);
}

(async () => {
  const args = ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--enable-unsafe-swiftshader"];
  if (fakeVideo) args.push(`--use-file-for-fake-video-capture=${path.resolve(fakeVideo)}`);
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE, args });
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2, permissions: ["camera"] });
  await context.addInitScript(FAKE_MIDI);
  const page = await context.newPage();

  // Tài khoản mới + một bài để có dữ liệu thật
  // Trang đăng nhập (làm lại 2026-09-17): "Đăng ký" là tab; ?tab=register mở thẳng tab đăng ký.
  await page.goto(`${baseUrl}/login?tab=register`, { waitUntil: "networkidle" });
  await page.locator('input[type="email"]').fill(`shots${Date.now()}@aurora.local`);
  await page.locator('input[type="password"]').first().fill("matkhau123");
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(2500);

  await page.goto(`${baseUrl}/upload`, { waitUntil: "networkidle" });
  await page.locator('input[type="file"]').first().setInputFiles(path.resolve(midiPath));
  await page.waitForTimeout(1000);
  await page.getByRole("button", { name: /nhập/i }).first().click();
  await page.waitForTimeout(4000);
  const href = (await page.locator('a[href*="/learn/"]').first().getAttribute("href")) || "";
  const songId = (href.match(/\/learn\/([^/?#]+)/) || [])[1];

  // 1) Trang học bài: chơi 2 lượt ở chế độ chấm điểm để có dữ liệu tiến độ thật.
  //    Lượt 1 chụp lúc nốt đang rơi; lượt 2 chụp bảng kết quả.
  const learnUrl = `${baseUrl}/learn/${songId || "demo-ode-to-joy"}`;
  // Chơi THEO phím đang được nhắc (như người chơi thật) để dữ liệu tiến độ trong ảnh có nghĩa; trước 2026-09-19 gửi 6 nốt
  // cố định không khớp bài nên mọi buổi tập 0 điểm và ảnh "Tiến độ" trông như sản phẩm hỏng. Lượt 1 bỏ sót vài nốt để
  // biểu đồ có lên xuống thật.
  const playAlong = async (seconds, skipEvery) => {
    const sent = new Set();
    const t0 = Date.now();
    let n = 0;
    while (Date.now() - t0 < seconds * 1000) {
      if (await page.getByRole("button", { name: "Chơi lại" }).count()) break;
      const guides = await page.evaluate(() =>
        [...document.querySelectorAll('.piano-key[data-guide="true"]')].map((k) => Number(k.dataset.midi)),
      );
      for (const m of guides) {
        if (sent.has(m)) continue;
        sent.add(m);
        n++;
        if (skipEvery && n % skipEvery === 0) continue;
        await page.evaluate((x) => window.__sendMidi(0x90, x, 90), m);
        setTimeout(() => page.evaluate((x) => window.__sendMidi(0x80, x, 0), m).catch(() => {}), 180);
      }
      for (const m of [...sent]) if (!guides.includes(m)) sent.delete(m);
      await page.waitForTimeout(40);
    }
  };
  for (const luot of [1, 2]) {
    await page.goto(learnUrl, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /chấm điểm/i }).first().click();
    await page.getByRole("button", { name: /kết nối midi/i }).first().click();
    await page.getByRole("button", { name: /^bắt đầu$/i }).first().click();
    await page.waitForTimeout(3200);
    if (luot === 1) await shot(page.locator("main"), `${outDir}/product-learn.png`);
    await playAlong(60, luot === 1 ? 4 : 0);
    if (!(await page.getByRole("button", { name: "Chơi lại" }).count())) {
      await page.getByRole("button", { name: /kết thúc/i }).first().click();
    }
    await page.waitForTimeout(2500);
    if (luot === 2) {
      const dialog = page.locator("div").filter({ hasText: /NỐT ĐÚNG/ }).last();
      await shot((await dialog.count()) ? dialog : page.locator("main"), `${outDir}/product-ketqua.png`);
    }
  }

  // 2) Camera: bật ở trang chơi tự do với video giả
  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle" });
  const camToggle = page.getByRole("button", { name: /camera/i }).first();
  await camToggle.click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  // Chờ tới lúc camera THẬT SỰ thấy tay (nhãn "Đã thấy N bàn tay"), tối đa 40 s
  await page
    .locator('[data-testid="camera-hand-status"]')
    .filter({ hasText: /Đã thấy/ })
    .first()
    .waitFor({ timeout: 40000 })
    .catch(() => console.log("canh bao: camera chua thay tay, van chup"));
  await page.waitForTimeout(600);
  // Khung camera = thẻ .card bao quanh thẻ <video>
  const camPanel = page.locator("video").locator("xpath=ancestor::div[contains(@class,'card')][1]");
  await shot((await camPanel.count()) ? camPanel.first() : page.locator("main"), `${outDir}/product-camera.png`);

  // 3) Trình sửa bài: dùng bài mẫu (nhiều nốt hơn nên ảnh minh họa rõ hơn bài test)
  await page.goto(`${baseUrl}/editor/demo-ode-to-joy`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  await shot(page.locator("main"), `${outDir}/product-editor.png`);

  // 4) Tiến độ (đã có 1 buổi tập từ bước 1)
  await page.goto(`${baseUrl}/progress`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  await shot(page.locator("main"), `${outDir}/product-progress.png`);

  await browser.close();
})().catch((e) => {
  console.error("LOI CHUP:", e.message);
  process.exit(1);
});

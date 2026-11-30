// E2E trang Học bài khi bật camera (khách báo 2026-09-19):
//   1) Máy tính: video camera nằm CẠNH vùng nốt rơi + bàn phím, cả hai cùng nằm trong màn hình, không phải cuộn.
//   2) Điện thoại: video nằm NGAY TRÊN vùng nốt rơi.
//   3) Chế độ "Đàn thật": chưa kết nối đàn thì báo ngay trên video; chưa hiệu chỉnh 4 góc thì không đánh dấu ngón;
//      kết nối MIDI (thiết bị giả) thì bước 1 xong và lời báo chuyển sang bước hiệu chỉnh; hiệu chỉnh xong thì hết báo.
// Dùng: BROWSER_EXE=... node learn-layout-test.js <baseUrl> <video camera giả> <thư mục ảnh>
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const [baseUrl, video, outDir = "."] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

const FAKE_MIDI = () => {
  const listeners = { input: null };
  const input = {
    id: "fake-1",
    name: "PianoAI Fake MIDI",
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
    return Boolean(listeners.input);
  };
  window.__PIANOAI_HAND_RECORD__ = [];
};

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

async function openLearn(browser, viewport) {
  const context = await browser.newContext({ viewport, permissions: ["camera"] });
  await context.addInitScript(FAKE_MIDI);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${baseUrl}/learn/demo-ode-to-joy`, { waitUntil: "networkidle", timeout: 120000 });
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForFunction(() => window.__PIANOAI_HAND_RECORD__.length > 10, null, { timeout: 120000 });
  return { page, context, errors };
}

const rectOf = (page, selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  }, selector);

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

  // 1) Máy tính 1440x900
  {
    const { page, context, errors } = await openLearn(browser, { width: 1440, height: 900 });
    await page.locator("video").scrollIntoViewIfNeeded();
    const cam = await rectOf(page, "video");
    const falling = await rectOf(page, "canvas:not(.-scale-x-100)");
    const keys = await page.evaluate(() => {
      const all = [...document.querySelectorAll(".piano-key")].map((k) => k.getBoundingClientRect());
      return all.length ? { top: Math.min(...all.map((r) => r.top)), bottom: Math.max(...all.map((r) => r.bottom)) } : null;
    });
    const inView = (r) => r && r.top >= 0 && r.bottom <= 900;
    check("máy tính: video nằm cạnh (bên phải) vùng nốt rơi", Boolean(cam && falling && cam.left >= falling.right - 1), JSON.stringify({ cam, falling }));
    check("máy tính: video và bàn phím cùng nằm trong màn hình", inView(cam) && inView(keys), JSON.stringify({ cam, keys }));
    await page.screenshot({ path: path.join(outDir, "learn-desktop-air.png") });

    // 3) Đàn thật
    await page.getByRole("button", { name: /^Đàn thật/ }).click();
    await page.waitForTimeout(1500);
    const problem1 = await page.locator('[data-testid="camera-attribute-problem"]').innerText().catch(() => null);
    check("đàn thật: chưa kết nối đàn thì báo trên video", Boolean(problem1 && problem1.includes("Chưa kết nối đàn thật")), problem1 ?? "");
    const hoverUncal = await page.evaluate(() => document.querySelectorAll('.piano-key[data-hover="true"]').length);
    const tipsUncal = await page.evaluate(() => window.__PIANOAI_HAND_RECORD__.slice(-10).reduce((n, r) => n + r.tips.length, 0));
    check("đàn thật: chưa hiệu chỉnh thì không đánh dấu ngón", hoverUncal === 0 && tipsUncal === 0, `hover=${hoverUncal} tips=${tipsUncal}`);
    await page.screenshot({ path: path.join(outDir, "learn-desktop-real-1.png") });

    // Nút kết nối trong khung camera và nút trên thanh công cụ dùng CHUNG một kết nối.
    await page.locator(".card").filter({ hasText: "Chơi với đàn thật" }).getByRole("button", { name: "Kết nối MIDI" }).click();
    await page.waitForTimeout(500);
    const toolbarLabel = await page.getByRole("button", { name: /MIDI \(\d+ thiết bị\)/ }).innerText().catch(() => null);
    check("kết nối MIDI trong khung camera thì thanh công cụ cũng báo đã kết nối", Boolean(toolbarLabel), toolbarLabel ?? "");
    const problem2 = await page.locator('[data-testid="camera-attribute-problem"]').innerText().catch(() => null);
    check("đàn thật: đã kết nối thì lời báo chuyển sang hiệu chỉnh 4 góc", Boolean(problem2 && problem2.includes("Chưa hiệu chỉnh 4 góc")), problem2 ?? "");
    // Một nốt MIDI chỉ vào bus MỘT lần dù có hai nơi dùng kết nối: phím C4 sáng rồi tắt hẳn sau noteoff.
    await page.evaluate(() => window.__sendMidi(0x90, 60, 100));
    await page.waitForTimeout(200);
    const lit = await page.evaluate(() => document.querySelector('.piano-key[data-midi="60"]')?.getAttribute("data-active"));
    await page.evaluate(() => window.__sendMidi(0x80, 60, 0));
    await page.waitForTimeout(200);
    const off = await page.evaluate(() => document.querySelector('.piano-key[data-midi="60"]')?.getAttribute("data-active"));
    check("nốt MIDI làm phím sáng rồi tắt", lit === "true" && off === "false", `lit=${lit} off=${off}`);

    // Hiệu chỉnh 4 góc bằng cách bấm trên video
    await page.getByRole("button", { name: "Hiệu chỉnh 4 góc" }).click();
    const v = await rectOf(page, "video");
    const pts = [
      [0.1, 0.55],
      [0.9, 0.55],
      [0.9, 0.85],
      [0.1, 0.85],
    ];
    for (const [x, y] of pts) await page.mouse.click(v.left + (v.right - v.left) * x, v.top + (v.bottom - v.top) * y);
    await page.waitForTimeout(1500);
    const problem3 = await page.locator('[data-testid="camera-attribute-problem"]').count();
    const tipsCal = await page.evaluate(() => window.__PIANOAI_HAND_RECORD__.slice(-10).reduce((n, r) => n + r.tips.length, 0));
    check("đàn thật: hiệu chỉnh xong thì hết báo và bắt đầu chiếu đầu ngón", problem3 === 0 && tipsCal > 0, `banner=${problem3} tips=${tipsCal}`);
    const needTags = await page.evaluate(() => document.body.innerText.includes("Cần đàn MIDI hoặc micro") && document.body.innerText.includes("Không cần đàn"));
    check("nút chọn chế độ ghi rõ yêu cầu (kể cả bố cục gọn)", needTags);
    // Nhắc tư thế: tối đa một dòng mỗi tay (trước đây mỗi ngón một khung, che video trên điện thoại).
    let maxPosture = 0;
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(250);
      maxPosture = Math.max(maxPosture, await page.locator('[data-testid="camera-posture"] > span').count());
    }
    check("nhắc tư thế tối đa 1 dòng mỗi tay", maxPosture <= 2, `nhiều nhất ${maxPosture} dòng`);
    await page.screenshot({ path: path.join(outDir, "learn-desktop-real-2.png") });
    check("máy tính: không có lỗi JavaScript", errors.length === 0, errors.slice(0, 3).join(" | "));
    await context.close();
  }

  // 2) Điện thoại 390x844 (bố cục gọn: hướng dẫn thu vào mục mở ra được)
  {
    const { page, context, errors } = await openLearn(browser, { width: 390, height: 844 });
    const cam = await rectOf(page, "video");
    const falling = await rectOf(page, "canvas:not(.-scale-x-100)");
    check("điện thoại: video nằm trên vùng nốt rơi", Boolean(cam && falling && cam.bottom <= falling.top), JSON.stringify({ cam, falling }));
    // Cuộn video lên sát đầu màn hình: vùng nốt rơi phải bắt đầu hiện ra trong cùng màn hình (nhìn được cả hai).
    await page.evaluate(() => document.querySelector("video").scrollIntoView({ block: "start" }));
    await page.waitForTimeout(300);
    const cam2 = await rectOf(page, "video");
    const falling2 = await rectOf(page, "canvas:not(.-scale-x-100)");
    check(
      "điện thoại: video ở đầu màn hình thì vùng nốt rơi cũng trong màn hình",
      Boolean(cam2 && falling2 && cam2.top >= -1 && falling2.top < 844 - 150),
      JSON.stringify({ cam: cam2, falling: falling2 }),
    );
    await page.screenshot({ path: path.join(outDir, "learn-mobile.png"), fullPage: true });
    check("điện thoại: không có lỗi JavaScript", errors.length === 0, errors.slice(0, 3).join(" | "));
    await context.close();
  }

  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error("LEARN LAYOUT E2E ERROR:", e);
  process.exit(1);
});

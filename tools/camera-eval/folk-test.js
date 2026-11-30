// E2E đàn tranh / đàn nguyệt trên trang Học bài (phản hồi khách 19.09.26):
//   1) Dải làn dưới nốt rơi THẲNG HÀNG với vùng nốt rơi (cùng mép trái, cùng bề rộng, mỗi cao độ một làn).
//   2) Nốt của bài không có sẵn trên đàn (Mi trên đàn nguyệt dây Bắc, Fa trên đàn tranh Hò = Sol) có làn "nhấn" riêng.
//   3) Chơi HẾT bài ở chế độ chờ nốt bằng cách bấm đúng làn đang được nhắc: mọi nốt đều bấm được (không nốt nào "không thấy đâu").
//   4) Gợi ý cách lên dây: bấm "Chuyển sang ..." thì hết làn nhấn.
//   5) Camera (chế độ Trên không) mở được cho đàn tranh, nhấn bằng camera làm sáng làn.
// Dùng: BROWSER_EXE=... node folk-test.js <baseUrl> <video camera giả> <thư mục ảnh>
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const [baseUrl, video, outDir = "."] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

async function alignment(page) {
  return page.evaluate(() => {
    const strip = document.querySelector('[data-testid="instrument-lanes"]');
    const canvas = [...document.querySelectorAll("canvas")].find((c) => !c.classList.contains("-scale-x-100"));
    if (!strip || !canvas) return null;
    const a = strip.getBoundingClientRect();
    const b = canvas.getBoundingClientRect();
    return { stripLeft: a.left, stripWidth: a.width, notesLeft: b.left, notesWidth: b.width, lanes: strip.children.length };
  });
}

/** Chơi hết bài ở chế độ chờ nốt: mỗi vòng bấm các làn đang được nhắc. */
async function playThrough(page, label) {
  // Từ 20.09.26 có hai nút Bắt đầu: trên thanh công cụ và ngay giữa vùng nốt rơi (khách không thấy nút khi đã cuộn xuống).
  await page.getByRole("button", { name: "Bắt đầu" }).first().click();
  let clicks = 0;
  const start = Date.now();
  while (Date.now() - start < 120000) {
    if (await page.getByRole("button", { name: "Chơi lại" }).count()) break;
    const guides = page.locator('[data-testid="instrument-lanes"] button[data-guide="true"]');
    const n = await guides.count();
    if (n > 0) {
      for (let i = 0; i < n; i++) {
        await guides.nth(0).dispatchEvent("pointerdown");
        clicks++;
      }
    }
    await page.waitForTimeout(120);
  }
  const summary = await page.locator(".card.max-w-2xl").innerText().catch(() => "");
  return { clicks, summary: summary.replace(/\s+/g, " ").slice(0, 400) };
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
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["camera"] });
  await context.addInitScript(() => {
    window.__PIANOAI_HAND_RECORD__ = [];
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${baseUrl}/learn/demo-ode-to-joy`, { waitUntil: "networkidle", timeout: 120000 });

  for (const ins of [
    { name: "Đàn nguyệt", bendMidi: 64, bendName: "Mi 4 (dây Bắc)" },
    { name: "Đàn tranh", bendMidi: 65, bendName: "Fa 4 (Hò = Sol)" },
  ]) {
    await page.getByRole("button", { name: ins.name, exact: true }).click();
    await page.waitForTimeout(500);
    const al = await alignment(page);
    check(
      `${ins.name}: dải làn thẳng hàng với nốt rơi`,
      Boolean(al && Math.abs(al.stripLeft - al.notesLeft) <= 1 && Math.abs(al.stripWidth - al.notesWidth) <= 1),
      JSON.stringify(al),
    );
    const kind = await page.locator(`[data-testid="instrument-lanes"] button[data-midi="${ins.bendMidi}"]`).getAttribute("data-kind").catch(() => null);
    check(`${ins.name}: ${ins.bendName} có làn nhấn riêng`, kind === "bend", `data-kind=${kind}`);
    await page.locator('[data-testid="instrument-lanes"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(outDir, `${ins.name === "Đàn nguyệt" ? "nguyet" : "tranh"}-idle.png`) });

    const r = await playThrough(page, ins.name);
    check(`${ins.name}: chơi hết bài bằng các làn được nhắc`, r.summary.includes("điểm"), `bấm ${r.clicks} lần | ${r.summary.slice(0, 220)}`);
    await page.screenshot({ path: path.join(outDir, `${ins.name === "Đàn nguyệt" ? "nguyet" : "tranh"}-result.png`) });
    // Đóng hộp kết quả
    const close = page.getByRole("button", { name: "Đóng", exact: true });
    if (await close.count()) await close.first().click();
    await page.waitForTimeout(300);
  }

  // Gợi ý cách lên dây (đàn nguyệt)
  await page.getByRole("button", { name: "Đàn nguyệt", exact: true }).click();
  await page.waitForTimeout(300);
  const sugg = page.getByRole("button", { name: /^Chuyển sang / });
  const suggText = (await sugg.count()) ? await sugg.first().innerText() : null;
  if (suggText) await sugg.first().click();
  await page.waitForTimeout(300);
  const bendsAfter = await page.locator('[data-testid="instrument-lanes"] button[data-kind="bend"]').count();
  check("đàn nguyệt: chuyển theo gợi ý thì hết làn nhấn", Boolean(suggText) && bendsAfter === 0, `${suggText} -> làn nhấn còn ${bendsAfter}`);

  // Camera cho đàn tranh
  await page.getByRole("button", { name: "Đàn tranh", exact: true }).click();
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForFunction(() => window.__PIANOAI_HAND_RECORD__.length > 20, null, { timeout: 120000 });
  const single = await page.locator('[data-testid="camera-single-mode"]').innerText().catch(() => null);
  check("đàn tranh: camera chỉ có chế độ Trên không, có giải thích", Boolean(single && single.includes("Trên không")), single ?? "");
  let lit = 0;
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(250);
    lit = Math.max(lit, await page.locator('[data-testid="instrument-lanes"] button[data-active="true"]').count());
  }
  check("đàn tranh: nhấn bằng camera làm sáng làn", lit > 0, `nhiều nhất ${lit} làn sáng cùng lúc`);
  await page.locator("video").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(outDir, "tranh-camera.png") });

  check("không có lỗi JavaScript", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error("FOLK E2E ERROR:", e);
  process.exit(1);
});

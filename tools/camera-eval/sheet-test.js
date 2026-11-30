// E2E bản nhạc (sheet) trên trang Học bài (khách 19.09.26: "app tạo sheet nhạc và hướng dẫn"):
//   1) Bật "Bản nhạc": OpenSheetMusicDisplay vẽ ra SVG có hai khuông (tay phải / tay trái).
//   2) Bấm "Nghe mẫu": con trỏ trên sheet di chuyển theo bài (vị trí đổi theo thời gian).
//   3) Không có lỗi JavaScript.
// Dùng: BROWSER_EXE=... node sheet-test.js <baseUrl> <thư mục ảnh> [songId]
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const [baseUrl, outDir = ".", songId = "demo-ode-to-joy"] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${baseUrl}/learn/${songId}`, { waitUntil: "networkidle", timeout: 120000 });
  await page.getByRole("button", { name: "Bản nhạc", exact: true }).click();
  await page.locator('[data-testid="sheet-view"] svg').first().waitFor({ timeout: 60000 }).catch(() => {});
  const info = await page.evaluate(() => {
    const box = document.querySelector('[data-testid="sheet-view"]');
    const svg = box?.querySelector("svg");
    return {
      svg: Boolean(svg),
      noteheads: box ? box.querySelectorAll(".vf-notehead").length : 0,
      text: box?.innerText.slice(0, 160) ?? "",
    };
  });
  check("bản nhạc được vẽ (SVG có đầu nốt)", info.svg && info.noteheads > 0, JSON.stringify(info));
  const labels = await page.evaluate(() => document.querySelector('[data-testid="sheet-view"] svg')?.textContent ?? "");
  check("có tên khuông Tay phải / Tay trái", labels.includes("Tay phải") && labels.includes("Tay trái"), labels.slice(0, 80));

  const cursorPos = () =>
    page.evaluate(() => {
      const c = document.querySelector('[data-testid="sheet-view"] img[id^="cursorImg"]');
      if (!c) return null;
      const r = c.getBoundingClientRect();
      return Math.round(r.left) + "," + Math.round(r.top);
    });
  const before = await cursorPos();
  await page.getByRole("button", { name: "Nghe mẫu" }).click();
  await page.waitForTimeout(6000);
  const after = await cursorPos();
  check("con trỏ trên sheet chạy theo bài khi nghe mẫu", before !== null && after !== null && before !== after, `${before} -> ${after}`);
  await page.locator('[data-testid="sheet-view"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(outDir, "sheet.png") });
  await page.getByRole("button", { name: "Dừng nghe" }).click().catch(() => {});

  check("không có lỗi JavaScript", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error("SHEET E2E ERROR:", e);
  process.exit(1);
});

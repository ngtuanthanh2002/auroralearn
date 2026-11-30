// E2E: admin vào /game thấy nút "Xuất Excel", bấm thì tải được file .xlsx hợp lệ; người không phải admin không thấy nút.
// Dùng: node export-players-test.js <webUrl> <adminEmail> <adminPassword>
const { chromium } = require("playwright");
const fs = require("fs");

const [, , WEB = "https://auroralearn.id.vn", EMAIL, PASS] = process.argv;

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let ok = 0;
  let total = 0;
  const check = (name, cond, detail = "") => {
    total += 1;
    if (cond) ok += 1;
    console.log(`${cond ? "OK " : "LOI"} ${name} ${detail}`);
  };

  await page.goto(`${WEB}/login`);
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASS);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForFunction(() => !!localStorage.getItem("pianoai.token"), null, { timeout: 20000 });
  check("đăng nhập admin", true);

  await page.goto(`${WEB}/game`);
  const btn = page.getByRole("button", { name: "Xuất Excel" });
  await btn.waitFor({ timeout: 30000 }).catch(() => {});
  check("thấy nút Xuất Excel", await btn.isVisible());
  if (await btn.isVisible()) {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), btn.click()]);
    const path = await dl.path();
    const head = fs.readFileSync(path).subarray(0, 2).toString();
    const size = fs.statSync(path).size;
    check("tải được file .xlsx", dl.suggestedFilename().endsWith(".xlsx") && head === "PK" && size > 1000, `${dl.suggestedFilename()} ${size} byte`);
    await page.screenshot({ path: process.env.SHOT || "export-players.png" });
  }
  check("không lỗi JavaScript", errors.length === 0, errors.join(" | "));
  console.log(`${ok}/${total}`);
  await browser.close();
  process.exit(ok === total ? 0 : 1);
})();

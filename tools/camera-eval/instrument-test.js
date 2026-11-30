// E2E nhạc cụ dân tộc: mở /play, chọn đàn tranh rồi đàn nguyệt, gảy vài dây, kiểm tra có nốt vào hệ thống.
// Dùng: BROWSER_EXE=... node instrument-test.js <baseUrl> <thư mục ảnh>
const { chromium } = require("playwright");
const [baseUrl = "http://localhost:3000", outDir = ".e2e-shots"] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 })).newPage();
  const errors = [];
  require("fs").mkdirSync(outDir, { recursive: true });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 150)));

  for (const [ten, nhan] of [["dan-tranh", "Đàn tranh"], ["dan-nguyet", "Đàn nguyệt"]]) {
    await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle", timeout: 60000 });
    await page.getByRole("button", { name: nhan, exact: true }).first().click();
    await page.waitForTimeout(800);
    // Dải làn (từ 2026-09-19): mỗi cao độ một làn; sơ đồ phím đàn nguyệt nằm trong mục thu gọn.
    const nutDay = page.locator('[data-testid="instrument-lanes"] button');
    const soNut = await nutDay.count();
    // Gảy 3 vị trí
    for (const i of [0, 1, 2]) {
      if (i < soNut) {
        await nutDay.nth(i).click();
        await page.waitForTimeout(350);
      }
    }
    await page.waitForTimeout(500);
    const text = await page.evaluate(() => document.body.innerText);
    const vuaGay = (text.match(/Vừa chơi[^\n]*/) || [])[0] || "";
    await page.screenshot({ path: `${outDir}/${ten}.png`, fullPage: false });
    console.log(JSON.stringify({ nhacCu: nhan, soViTriGay: soNut, vuaGay }));
  }
  console.log("loi JS:", JSON.stringify([...new Set(errors)].slice(0, 5)));
  await browser.close();
})().catch((e) => {
  console.error("LOI:", e.message);
  process.exit(1);
});

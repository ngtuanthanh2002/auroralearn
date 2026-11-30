// Chụp ảnh các trang để rà soát giao diện. Dùng: BROWSER_EXE=... node shots.js <baseUrl> <thuMucRa> [desktop|mobile]
const { chromium } = require("playwright");
const [baseUrl = "http://localhost:3000", outDir = ".e2e-shots", mode = "desktop"] = process.argv.slice(2);
require("fs").mkdirSync(outDir, { recursive: true });
const PAGES = [["home", "/"], ["library", "/library"], ["learn", "/learn/demo-ode-to-joy"], ["play", "/play"], ["upload", "/upload"], ["login", "/login"]];
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const viewport = mode === "mobile" ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  for (const [name, path] of PAGES) {
    await page.goto(baseUrl + path, { waitUntil: "networkidle", timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${outDir}/${mode}-${name}.png`, fullPage: name !== "learn" && name !== "play" });
    console.log(`${mode}-${name}.png`);
  }
  await browser.close();
})();

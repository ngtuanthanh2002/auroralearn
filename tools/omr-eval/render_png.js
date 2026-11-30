// Chụp SVG (Verovio) thành PNG nền trắng, như một trang sheet in ra. Dùng: BROWSER_EXE=... node render_png.js <thư mục bộ đo>
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const [dir] = process.argv.slice(2);
(async () => {
  const svgDir = path.join(dir, "svg");
  const pngDir = path.join(dir, "clean");
  fs.mkdirSync(pngDir, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 });
  for (const f of fs.readdirSync(svgDir).filter((x) => x.endsWith(".svg"))) {
    const svg = fs.readFileSync(path.join(svgDir, f), "utf8");
    await page.setContent(`<html><body style="margin:0;background:#fff"><div id="s" style="display:inline-block;padding:40px;background:#fff">${svg}</div></body></html>`);
    await page.locator("#s").screenshot({ path: path.join(pngDir, f.replace(".svg", ".png")) });
  }
  await browser.close();
  console.log("xong", fs.readdirSync(pngDir).length, "ảnh");
})();

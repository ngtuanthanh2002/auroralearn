// In bản nhạc MusicXML ra PDF A4 bằng OpenSheetMusicDisplay trong Chrome (cùng thư viện web dùng để vẽ sheet).
// Dùng: BROWSER_EXE=... node render_sheet.js <file.musicxml> <file.pdf> [file.png]
// Cần playwright (lấy từ tools/camera-eval/node_modules: đặt NODE_PATH tới đó).
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const [xmlPath, pdfPath, pngPath] = process.argv.slice(2);
const OSMD = path.resolve(__dirname, "../../web/node_modules/opensheetmusicdisplay/build/opensheetmusicdisplay.min.js");

(async () => {
  const xml = fs.readFileSync(xmlPath, "utf8");
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const page = await (await browser.newContext({ viewport: { width: 794, height: 1123 } })).newPage();
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><style>
      body{margin:0;font-family:"Segoe UI",Arial,sans-serif;color:#111}
      #sheet{width:794px}
      .foot{padding:0 48px 24px;font-size:11px;color:#555;line-height:1.5}
    </style></head><body><div id="sheet"></div>
    <div class="foot"><b>Trong mini game:</b> bài chơi 4 lần liền; lần đầu nốt đen = 100, từ lần thứ hai nhanh dần
    tới nốt đen = 200 (tổng khoảng 46 giây).<br>
    Giai điệu Happy Birthday to You (Mildred J. Hill, Patty S. Hill, 1893) thuộc phạm vi công cộng.
    Phần đệm và bản dùng trong mini game: Aurora (auroralearn.id.vn).</div></body></html>`,
  );
  await page.addScriptTag({ path: OSMD });
  const ok = await page.evaluate(async (data) => {
    const osmd = new opensheetmusicdisplay.OpenSheetMusicDisplay(document.getElementById("sheet"), {
      autoResize: false,
      drawTitle: true,
      drawSubtitle: true,
      drawComposer: true,
      drawPartNames: false,
      drawMeasureNumbers: true,
      pageFormat: "Endless",
    });
    await osmd.load(data);
    osmd.zoom = 1.0;
    osmd.render();
    return document.querySelectorAll("#sheet svg").length;
  }, xml);
  if (!ok) throw new Error("OSMD không vẽ được bản nhạc");
  if (pngPath) await page.screenshot({ path: pngPath, fullPage: true });
  await page.pdf({ path: pdfPath, format: "A4", printBackground: true, margin: { top: "12mm", bottom: "12mm", left: "8mm", right: "8mm" } });
  await browser.close();
  console.log(`đã in ${pdfPath}`);
})();

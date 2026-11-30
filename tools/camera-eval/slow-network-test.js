// Trang Học bài trên MẠNG CHẬM (khách báo 2026-09-20 đợt 7: "bấm học bài em đã tải lên nhưng nó như này" - ảnh chỉ có
// một ô xám, không chữ, không lỗi).
//
// Nguyên nhân: trong lúc chờ dữ liệu bài, trang chỉ vẽ một ô xám `animate-pulse` không có chữ. Nhật ký API cho thấy
// request của khách mất 10-27 giây (Song JSON 146 KB, lúc đó server chưa nén), nên khách nhìn ô xám rất lâu và tưởng lỗi.
//
// Script bóp băng thông bằng CDP rồi kiểm tra: có chữ "Đang tải bài hát", và sau 8 giây có lời nhắc mạng chậm + nút Tải lại.
// Dùng: BROWSER_EXE=... node slow-network-test.js <baseUrl> <token> <songId> [kbps] [thư mục ảnh]
const { chromium } = require("playwright");
const path = require("path");

const [baseUrl, token, songId, kbps = "60", outDir = "."] = process.argv.slice(2);
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript((t) => localStorage.setItem("pianoai.token", t), token);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  // Nạp trước một bài demo để chunk JavaScript đã nằm trong bộ nhớ đệm: phép đo chỉ còn phần tải dữ liệu bài.
  await page.goto(`${baseUrl}/learn/demo-ode-to-joy`, { waitUntil: "networkidle", timeout: 120000 });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 300,
    downloadThroughput: (Number(kbps) * 1024) / 8,
    uploadThroughput: (Number(kbps) * 1024) / 8,
  });

  const t0 = Date.now();
  await page.goto(`${baseUrl}/learn/${songId}`, { waitUntil: "commit", timeout: 180000 });
  await page.waitForTimeout(3000);
  const early = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  check("đang chờ thì có chữ báo đang tải", /Đang tải bài hát|Đang mở phòng tập/.test(early), early.slice(0, 120));

  await page.waitForTimeout(7000);
  const late = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  check("chờ lâu thì báo mạng chậm", /Mạng đang chậm/.test(late) || /Bắt đầu/.test(late), late.slice(0, 160));

  // Chờ tới khi bài lên (hoặc hết giờ) để biết thực tế mất bao lâu ở tốc độ này.
  const loaded = await page
    .waitForFunction(() => document.querySelectorAll(".piano-key").length > 0, null, { timeout: 180000 })
    .then(() => true)
    .catch(() => false);
  check(`bài lên được ở ${kbps} kbps`, loaded, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  check("không có lỗi JavaScript", errors.length === 0, errors.join(" | "));
  await page.screenshot({ path: path.join(outDir, `slow-learn-${kbps}kbps.png`) });
  await browser.close();
  console.log(`${results.filter(Boolean).length}/${results.length} OK`);
})();

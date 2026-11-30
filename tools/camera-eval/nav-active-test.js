// E2E menu chính (khách yêu cầu 2026-10-22: mục đang mở phải được tô sáng, bấm vào là biết ngay).
// Kiểm: aria-current="page" đúng mục ở từng trang (kể cả trang con /learn, /teach), mục đang mở có gạch mint,
// bấm mục khác thì mục vừa bấm sáng lên trước khi trang mới hiện, menu gập 390 px tô nền mint.
// Dùng: BROWSER_EXE=... node nav-active-test.js <baseUrl>
const { chromium } = require("playwright");
const [baseUrl = "http://localhost:3000"] = process.argv.slice(2);
const MINT = "rgb(23, 224, 188)";

const CASES = [
  ["/", []],
  ["/co-ban", ["Học cơ bản"]],
  ["/play", ["Chơi tự do"]],
  ["/library", ["Thư viện bài"]],
  ["/learn/demo-ode-to-joy", ["Thư viện bài"]],
  ["/editor/demo-ode-to-joy", ["Thư viện bài"]],
  ["/upload", ["Thêm bài hát"]],
  ["/trung-tam", ["Dành cho trung tâm"]],
  ["/classes", ["Dành cho trung tâm"]],
  ["/teach", ["Dành cho trung tâm"]],
  ["/progress", ["Tiến độ"]],
  ["/pricing", ["Bảng giá"]],
  ["/billing/result", ["Bảng giá"]],
];

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let pass = 0;
  let total = 0;
  const check = (name, ok, detail = "") => {
    total++;
    if (ok) pass++;
    console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? " | " + detail : ""}`);
  };

  for (const [path, expected] of CASES) {
    await page.goto(baseUrl + path, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(600);
    // Chỉ xét menu ngang (menu gập ẩn ở 1440 px nhưng vẫn có trong DOM)
    const active = await page.$$eval('nav[aria-label="Menu chính"] a[aria-current="page"]', (els) => els.map((e) => e.textContent.trim()));
    check(`${path}: mục đang mở = ${JSON.stringify(expected)}`, JSON.stringify(active) === JSON.stringify(expected), `thấy ${JSON.stringify(active)}`);
    if (expected.length) {
      const style = await page.$eval('nav[aria-label="Menu chính"] a[aria-current="page"]', (a) => {
        const label = a.querySelector("span");
        const bar = a.querySelector("span > span[aria-hidden]");
        return {
          pill: a.dataset.pill === "true",
          color: getComputedStyle(label).color,
          border: getComputedStyle(a).borderTopColor,
          barBg: bar ? getComputedStyle(bar).backgroundColor : null,
          barScale: bar ? getComputedStyle(bar).transform : null,
        };
      });
      // Mục "Dành cho trung tâm" là nút viền (2026-11-23): viền và chữ mint, không có gạch dưới.
      const ok = style.pill
        ? style.color === MINT && style.border === MINT
        : style.color === MINT && style.barBg === MINT && style.barScale !== "matrix(0, 0, 0, 1, 0, 0)";
      check(`${path}: ${style.pill ? "nút viền mint" : "chữ mint và gạch mint hiện"}`, ok, JSON.stringify(style));
    }
  }

  // Bấm mục khác: mục vừa bấm phải sáng (pending) trước khi điều hướng xong
  await page.goto(baseUrl + "/co-ban", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(500);
  const target = page.locator('nav[aria-label="Menu chính"] a', { hasText: "Thư viện bài" });
  await target.click({ noWaitAfter: true });
  const t0 = Date.now();
  let litAt = null;
  while (Date.now() - t0 < 4000) {
    const color = await target.evaluate((a) => getComputedStyle(a.querySelector("span")).color).catch(() => null);
    if (color === MINT) { litAt = Date.now() - t0; break; }
    await page.waitForTimeout(30);
  }
  check("bấm 'Thư viện bài' từ /co-ban: mục sáng lên", litAt !== null, `sau ${litAt} ms`);
  await page.waitForURL(/\/library/, { timeout: 30000 }).catch(() => {});
  check("điều hướng tới /library", page.url().includes("/library"), page.url());

  // Menu gập 390 px
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await m.goto(baseUrl + "/pricing", { waitUntil: "domcontentloaded", timeout: 60000 });
  await m.waitForTimeout(500);
  await m.click('summary[aria-label="Mở menu"]');
  await m.waitForTimeout(300);
  const mobile = await m.$eval('details nav a[aria-current="page"]', (a) => ({ text: a.textContent.trim(), bg: getComputedStyle(a).backgroundColor }));
  check("menu gập: mục đang mở nền mint", mobile.text === "Bảng giá" && mobile.bg === MINT, JSON.stringify(mobile));
  await m.click('details nav a[href="/co-ban"]');
  await m.waitForTimeout(800);
  const open = await m.$eval("details", (d) => d.open);
  check("menu gập tự đóng sau khi bấm mục", open === false, `open=${open}`);

  console.log(`\n${pass}/${total} OK; lỗi JS: ${JSON.stringify([...new Set(errors)].slice(0, 3))}`);
  await browser.close();
  process.exit(pass === total ? 0 : 1);
})().catch((e) => {
  console.error("LOI:", e.message);
  process.exit(1);
});

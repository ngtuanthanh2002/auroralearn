// E2E khung "Nhập từ ảnh sheet" ở /upload (KHÔNG bấm "Đọc ảnh": gửi thật sẽ chạy job trên Kaggle GPU).
//   1) Dán ảnh (Ctrl+V, giả bằng sự kiện paste có clipboardData) -> 1 trang.
//   2) Chọn thêm 2 ảnh -> 3 trang, nút ghi "Đọc 3 trang".
//   3) Đổi thứ tự, bỏ một trang.
//   4) Ảnh HEIC bị chặn kèm hướng dẫn; máy chủ từ chối file không phải ảnh dù đuôi .png (415).
//   5) Điện thoại 390px: không tràn ngang.
// Dùng: BROWSER_EXE=... node sheet-upload-test.js <baseUrl> <apiUrl> <ảnh1.png> <ảnh2.jpg> [thư mục ảnh chụp]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const [baseUrl, apiUrl, img1, img2, outDir = "."] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`${baseUrl}/login?tab=register`, { waitUntil: "networkidle", timeout: 120000 });
  await page.locator('input[type="email"]').fill(`sheet${Date.now()}@aurora.local`);
  await page.locator('input[type="password"]').first().fill("matkhau123");
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(2500);
  await page.goto(`${baseUrl}/upload`, { waitUntil: "networkidle" });

  const pages = page.locator('[data-testid="sheet-page"]');
  check("có khung Nhập từ ảnh sheet", (await page.getByRole("heading", { name: "Nhập từ ảnh sheet" }).count()) === 1);

  // 1) Dán ảnh
  const b64 = fs.readFileSync(img1).toString("base64");
  await page.evaluate((data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "image.png", { type: "image/png" }));
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, b64);
  await page.waitForTimeout(300);
  check("dán ảnh -> 1 trang", (await pages.count()) === 1, `${await pages.count()} trang`);

  // 2) Chọn thêm 2 ảnh
  await page.locator('[data-testid="sheet-input"]').setInputFiles([path.resolve(img2), path.resolve(img1)]);
  await page.waitForTimeout(300);
  const btn = page.getByRole("button", { name: /Đọc 3 trang/ });
  check("chọn thêm 2 ảnh -> 3 trang, nút 'Đọc 3 trang'", (await pages.count()) === 3 && (await btn.count()) === 1);
  await page.locator("#sheet-title").scrollIntoViewIfNeeded();
  await page.locator("section", { has: page.locator("#sheet-title") }).screenshot({ path: path.join(outDir, "sheet-3-pages.png") });

  // 3) Đổi thứ tự rồi bỏ trang
  const srcOf = (i) => pages.nth(i).locator("img").getAttribute("src");
  const [a0, a1] = [await srcOf(0), await srcOf(1)];
  await page.getByRole("button", { name: "Đưa trang 1 ra sau" }).click();
  check("đổi thứ tự trang 1 và 2", (await srcOf(0)) === a1 && (await srcOf(1)) === a0);
  check("trang đầu không có nút 'lên trước'", await page.getByRole("button", { name: "Đưa trang 1 lên trước" }).isDisabled());
  await page.getByRole("button", { name: "Bỏ trang 2" }).click();
  check("bỏ trang 2 -> 2 trang, thứ tự còn lại đúng", (await pages.count()) === 2 && (await srcOf(0)) === a1);

  // 4) HEIC bị chặn ở máy, file giả ảnh bị máy chủ từ chối
  await page.locator('[data-testid="sheet-input"]').setInputFiles({ name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: Buffer.from("heic") });
  await page.waitForTimeout(300);
  const heicErr = await page.getByText(/HEIC/).count();
  check("ảnh HEIC bị chặn kèm hướng dẫn, không thêm trang", heicErr > 0 && (await pages.count()) === 2);
  const status = await page.evaluate(async (api) => {
    const form = new FormData();
    form.append("files", new Blob(["<html>not an image</html>"], { type: "image/png" }), "trang.png");
    const r = await fetch(`${api}/api/songs/omr`, { method: "POST", body: form, headers: { Authorization: `Bearer ${localStorage.getItem("pianoai.token")}` } });
    return { status: r.status, detail: (await r.json()).detail };
  }, apiUrl);
  check("máy chủ từ chối file không phải ảnh (415)", status.status === 415, `${status.status} ${status.detail}`);

  // 5) Điện thoại
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("390px không tràn ngang", overflow <= 0, `lệch ${overflow}px`);
  await page.locator("section", { has: page.locator("#sheet-title") }).screenshot({ path: path.join(outDir, "sheet-mobile.png") });

  check("0 lỗi JavaScript", errors.length === 0, errors.join(" | "));
  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`${ok}/${results.length} OK`);
  process.exit(ok === results.length ? 0 : 1);
})();

// E2E linh vật trợ lý kéo thả được và footer (khách 2026-11-22: "cho hắn di chuyển được trong web, tại cái dòng chữ nó
// vướng"; "bấm học cơ bản rồi mà vẫn tô đậm chữ Luyện tập").
// Kiểm: kéo linh vật sang góc trái trên thì nó nằm đúng chỗ, bấm sau khi kéo KHÔNG mở khung chat, bấm thường thì mở và
// khung chat nằm trong màn hình cạnh linh vật; tải lại trang vẫn ở chỗ đã kéo; đổi sang màn hình nhỏ vẫn thấy linh vật;
// lời nhắc tự ẩn; footer: tên cột không mint, liên kết trang đang mở mint có aria-current.
// Dùng: BROWSER_EXE=... node chat-drag-test.js <baseUrl>
const { chromium } = require("playwright");
const [baseUrl = "http://localhost:3000"] = process.argv.slice(2);
const MINT = "rgb(23, 224, 188)";

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let pass = 0;
  let total = 0;
  const check = (name, ok, detail = "") => {
    total++;
    if (ok) pass++;
    console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? " | " + detail : ""}`);
  };
  const box = async (sel) => page.locator(sel).first().boundingBox();

  await page.goto(baseUrl + "/co-ban", { waitUntil: "domcontentloaded", timeout: 60000 });
  const mascot = page.locator("[data-chat-mascot]");
  await mascot.waitFor({ state: "visible", timeout: 30000 });
  const b0 = await box("[data-chat-mascot]");
  check("linh vật mặc định ở góc phải dưới", b0.x + b0.width > 1440 - 40 && b0.y + b0.height > 900 - 40, JSON.stringify(b0));

  // Lời nhắc hiện sau 6 s rồi tự ẩn sau 8 s nữa
  await page.waitForTimeout(7000);
  const tipShown = await page.locator("text=Chỗ nào chưa rõ thì hỏi mình nhé.").count();
  check("lời nhắc hiện lần đầu", tipShown === 1);
  await page.waitForTimeout(9000);
  const tipGone = await page.locator("text=Chỗ nào chưa rõ thì hỏi mình nhé.").count();
  check("lời nhắc tự ẩn sau 8 giây", tipGone === 0);

  // Kéo sang góc trái trên
  const cx = b0.x + b0.width / 2;
  const cy = b0.y + b0.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(cx + ((100 - cx) * i) / 20, cy + ((120 - cy) * i) / 20);
  await page.mouse.up();
  await page.waitForTimeout(200);
  const b1 = await box("[data-chat-mascot]");
  check("kéo xong linh vật ở gần (100, 120)", Math.abs(b1.x + b1.width / 2 - 100) < 4 && Math.abs(b1.y + b1.height / 2 - 120) < 4, JSON.stringify(b1));
  const openAfterDrag = await page.locator('[role="dialog"][aria-label="Trợ lý Aurora"]').count();
  check("kéo xong KHÔNG mở khung chat", openAfterDrag === 0);

  // Bấm thường: mở khung chat, khung nằm trong màn hình và sát linh vật
  await mascot.click();
  const dialog = page.locator('[role="dialog"][aria-label="Trợ lý Aurora"]');
  await dialog.waitFor({ state: "visible", timeout: 5000 });
  await page.waitForTimeout(500);
  const d = await dialog.boundingBox();
  check("khung chat nằm trọn trong màn hình", d.x >= 0 && d.y >= 0 && d.x + d.width <= 1440 && d.y + d.height <= 900, JSON.stringify(d));
  check("khung chat đứng cạnh linh vật (không ở góc phải cũ)", d.x < 700, `x=${d.x}`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  // Tải lại: vẫn ở chỗ đã kéo
  await page.reload({ waitUntil: "domcontentloaded" });
  await mascot.waitFor({ state: "visible", timeout: 30000 });
  const b2 = await box("[data-chat-mascot]");
  check("tải lại trang vẫn ở chỗ đã kéo", Math.abs(b2.x - b1.x) < 2 && Math.abs(b2.y - b1.y) < 2, JSON.stringify(b2));
  const tipAgain = await page.locator("text=Chỗ nào chưa rõ thì hỏi mình nhé.").count();
  check("lời nhắc không hiện lại", tipAgain === 0);

  // Màn hình nhỏ: vị trí lưu từ màn hình to vẫn nằm trong khung nhìn
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const b3 = await box("[data-chat-mascot]");
  check("390 px: linh vật vẫn trong màn hình", b3 && b3.x >= 0 && b3.y >= 0 && b3.x + b3.width <= 390 && b3.y + b3.height <= 844, JSON.stringify(b3));
  await page.setViewportSize({ width: 1440, height: 900 });

  // Footer
  await page.goto(baseUrl + "/co-ban", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(500);
  const headingColor = await page.$eval('footer nav[aria-label="Luyện tập"] h2', (h) => getComputedStyle(h).color);
  check("footer: tên cột Luyện tập không còn màu mint", headingColor !== MINT, headingColor);
  const activeFooter = await page.$$eval('footer a[aria-current="page"]', (els) => els.map((e) => ({ text: e.textContent.trim(), color: getComputedStyle(e).color })));
  check("footer: chỉ liên kết Học cơ bản sáng mint", activeFooter.length === 1 && activeFooter[0].text === "Học cơ bản" && activeFooter[0].color === MINT, JSON.stringify(activeFooter));
  await page.goto(baseUrl + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(500);
  const noneActive = await page.$$eval('footer a[aria-current="page"]', (els) => els.length);
  check("footer trang chủ: không liên kết nào sáng", noneActive === 0);

  check("không lỗi JavaScript", errors.length === 0, errors.join(" | "));
  console.log(`\n${pass}/${total} OK`);
  await browser.close();
  process.exit(pass === total ? 0 : 1);
})();

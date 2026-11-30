// E2E LUỒNG EMAIL: xác minh email, quên mật khẩu, đặt lại mật khẩu, thư báo bài mới.
//
// Đọc token thật từ thư (qua máy chủ Brevo giả) rồi bấm liên kết đó trên trình duyệt như người dùng.
// Cần: web ở :3001 (build với NEXT_PUBLIC_API_URL trỏ vào API thử), API ở :8011 (BREVO_BASE_URL trỏ
// vào :8098), fake_brevo.py ở :8098.
//
// Dùng: BROWSER_EXE="C:/.../chrome.exe" NODE_PATH="<camera-eval>/node_modules" \
//       node email-flow.js <baseUrl> <apiUrl> <brevoUrl>
const { chromium } = require("playwright");

const [
  baseUrl = "http://localhost:3001",
  apiUrl = "http://localhost:8011",
  brevoUrl = "http://localhost:8098",
] = process.argv.slice(2);

const stamp = Date.now();
const USER = { email: `mail${stamp}@example.com`, password: "matkhaucu123" };

const results = [];
const consoleErrors = [];

async function step(name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log(`OK   ${name} (${Date.now() - t0} ms) ${JSON.stringify(detail ?? "")}`);
    return detail;
  } catch (e) {
    results.push({ name, ok: false });
    console.log(`LOI  ${name}: ${String(e.message || e).slice(0, 400)}`);
    return null;
  }
}

async function lastMail(to) {
  const res = await fetch(`${brevoUrl}/_last?to=${encodeURIComponent(to)}`);
  if (!res.ok) throw new Error(`chưa có thư nào tới ${to}`);
  return res.json();
}

/** Chờ thư mới tới (thư đi ở luồng nền nên có độ trễ). */
async function waitMail(to, subjectPart, timeoutMs = 15000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const mail = await lastMail(to);
      if (!subjectPart || String(mail.subject).includes(subjectPart)) return mail;
    } catch {
      /* chưa có, chờ tiếp */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`chờ quá lâu mà không thấy thư "${subjectPart}" tới ${to}`);
}

function tokenOf(mail) {
  const m = /token=([A-Za-z0-9_-]+)/.exec(mail.textContent || mail.htmlContent || "");
  if (!m) throw new Error("không thấy token trong thư");
  return m[1];
}

async function loginUi(page, { email, password }) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForFunction(() => Boolean(localStorage.getItem("pianoai.token")), null, { timeout: 20000 });
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(`console: ${m.text().slice(0, 200)}`);
  });

  await step("đăng ký qua giao diện thì nhận được thư xác minh", async () => {
    await page.goto(`${baseUrl}/login?tab=register`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator('input[type="email"]').fill(USER.email);
    await page.locator('input[type="password"]').first().fill(USER.password);
    await page.locator('button[type="submit"]').click();
    await page.waitForFunction(() => Boolean(localStorage.getItem("pianoai.token")), null, { timeout: 20000 });
    const mail = await waitMail(USER.email, "Xác minh email");
    if (!mail.sender || mail.sender.name !== "Play Aurora") throw new Error(`tên người gửi lạ: ${JSON.stringify(mail.sender)}`);
    return { subject: mail.subject, sender: mail.sender.name };
  });

  await step("trang tiến độ nhắc email chưa xác minh", async () => {
    await page.goto(`${baseUrl}/progress`, { waitUntil: "domcontentloaded" });
    await page.getByText("Email chưa được xác minh").waitFor({ timeout: 20000 });
    return "có thẻ nhắc";
  });

  await step("bấm liên kết trong thư thì email được xác minh", async () => {
    const token = tokenOf(await lastMail(USER.email));
    await page.goto(`${baseUrl}/verify-email?token=${token}`, { waitUntil: "domcontentloaded" });
    await page.getByText("Đã xác minh email").waitFor({ timeout: 20000 });
    const me = await page.evaluate(async (base) => {
      const r = await fetch(`${base}/api/auth/me`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("pianoai.token")}` },
      });
      return r.json();
    }, apiUrl);
    if (me.emailVerified !== true) throw new Error("server vẫn báo chưa xác minh");
    return "đã xác minh";
  });

  await step("liên kết xác minh dùng lại lần hai thì báo lỗi", async () => {
    const token = tokenOf(await lastMail(USER.email));
    await page.goto(`${baseUrl}/verify-email?token=${token}`, { waitUntil: "domcontentloaded" });
    await page.getByText("Không xác minh được").waitFor({ timeout: 20000 });
    return "bị từ chối đúng";
  });

  await step("trang tiến độ hết nhắc sau khi xác minh", async () => {
    await page.goto(`${baseUrl}/progress`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    const text = await page.locator("main").innerText();
    if (text.includes("Email chưa được xác minh")) throw new Error("vẫn còn thẻ nhắc");
    return "đã ẩn";
  });

  await step("quên mật khẩu gửi được thư đặt lại", async () => {
    await page.evaluate(() => {
      localStorage.removeItem("pianoai.token");
      localStorage.removeItem("pianoai.user");
    });
    await page.goto(`${baseUrl}/forgot-password`, { waitUntil: "domcontentloaded" });
    await page.locator('input[type="email"]').fill(USER.email);
    await page.getByRole("button", { name: "Gửi liên kết đặt lại" }).click();
    await page.getByText("Đã gửi liên kết").waitFor({ timeout: 20000 });
    const mail = await waitMail(USER.email, "Đặt lại mật khẩu");
    return mail.subject;
  });

  const NEW_PASSWORD = "matkhaumoi456";
  await step("đặt mật khẩu mới rồi vào thẳng được", async () => {
    const token = tokenOf(await waitMail(USER.email, "Đặt lại mật khẩu"));
    await page.goto(`${baseUrl}/reset-password?token=${token}`, { waitUntil: "domcontentloaded" });
    const boxes = page.locator('input[type="password"]');
    await boxes.nth(0).fill(NEW_PASSWORD);
    await boxes.nth(1).fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Đặt mật khẩu mới" }).click();
    await page.getByText("Đã đổi mật khẩu").waitFor({ timeout: 20000 });
    const token2 = await page.evaluate(() => localStorage.getItem("pianoai.token"));
    if (!token2) throw new Error("chưa được đăng nhập sau khi đổi");
    return "đã đăng nhập";
  });

  await step("mật khẩu cũ không dùng được nữa", async () => {
    const res = await fetch(`${apiUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: USER.email, password: USER.password }),
    });
    if (res.status !== 401) throw new Error(`mong đợi 401, nhận ${res.status}`);
    return "bị từ chối đúng";
  });

  await step("đăng nhập bằng mật khẩu mới", async () => {
    await page.evaluate(() => {
      localStorage.removeItem("pianoai.token");
      localStorage.removeItem("pianoai.user");
    });
    await loginUi(page, { email: USER.email, password: NEW_PASSWORD });
    return "vào được";
  });

  await step("mở trang đặt lại không có mã thì báo rõ", async () => {
    await page.goto(`${baseUrl}/reset-password`, { waitUntil: "domcontentloaded" });
    await page.getByText("Liên kết không hợp lệ").waitFor({ timeout: 20000 });
    return "báo đúng";
  });

  const failed = results.filter((r) => !r.ok);
  console.log("\n=== TỔNG KẾT ===");
  console.log(`${results.length - failed.length}/${results.length} bước OK`);
  if (failed.length) console.log("Bước lỗi:", failed.map((f) => f.name).join(", "));
  const realErrors = consoleErrors.filter((e) => !/favicon|404 \(Not Found\)/i.test(e));
  console.log(`Lỗi JavaScript trên trang: ${realErrors.length}`);
  realErrors.slice(0, 10).forEach((e) => console.log("  ", e));

  await browser.close();
  process.exit(failed.length ? 1 : 0);
})();

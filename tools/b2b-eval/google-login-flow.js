// E2E đăng nhập Google với Google giả: thay thư viện gsi/client bằng bản giả gọi callback bằng token do fake_google.py ký.
// Máy chủ thật kiểm chữ ký qua GOOGLE_JWKS_URL=http://localhost:9911/certs. KHÔNG thử được popup Google thật.
// Dùng: BROWSER_EXE=... NODE_PATH=... node google-login-flow.js <baseUrl> <apiUrl> <fakeGoogleUrl> [thư mục ảnh]
const { chromium } = require("playwright");
const path = require("path");

const [baseUrl, apiUrl, fakeUrl, shotDir] = process.argv.slice(2);
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

const fakeClient = (credential) => `
  window.google = { accounts: { id: {
    initialize(c) { window.__gcfg = c; },
    renderButton(el, o) {
      window.__gopts = o;
      const b = document.createElement("button");
      b.type = "button"; b.textContent = "Tiếp tục với Google"; b.dataset.testid = "fake-google";
      b.onclick = () => window.__gcfg.callback({ credential: ${JSON.stringify(credential)}, select_by: "btn" });
      el.appendChild(b);
    },
  } } };`;

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const email = `gg-${Date.now()}@gmail.com`;
  const token = await (await fetch(`${fakeUrl}/token?email=${encodeURIComponent(email)}&sub=${Date.now()}`)).text();

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://accounts.google.com/gsi/client", (r) => r.fulfill({ contentType: "text/javascript", body: fakeClient(token) }));

  await page.goto(`${baseUrl}/login?next=/game`);
  await page.locator('[data-testid="fake-google"]').waitFor({ timeout: 30000 });
  check("nút Google hiện ở trang đăng nhập", true);
  const opts = await page.evaluate(() => ({ cfg: window.__gcfg.client_id, ...window.__gopts }));
  check("cấu hình đúng client id, tối đa 400 px", Boolean(opts.cfg) && opts.width > 0 && opts.width <= 400, JSON.stringify(opts));
  check("có dòng 'hoặc dùng email' và biểu mẫu email", (await page.getByText("hoặc dùng email").count()) === 1 && (await page.locator("#login-email").count()) === 1);
  if (shotDir) await page.screenshot({ path: path.join(shotDir, "google-login.png") });

  await page.click('[data-testid="fake-google"]');
  await page.waitForURL((u) => u.pathname === "/game", { timeout: 30000 });
  check("đăng nhập xong về đúng trang next", true, page.url());
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pianoai.user")));
  check("tài khoản mới đúng email, đã xác minh, đã liên kết", stored.email === email && stored.emailVerified === true && stored.googleLinked === true, JSON.stringify(stored));
  await page.locator("#nickname").waitFor({ timeout: 20000 });
  check("vào mini game được, yêu cầu đặt biệt danh", true);

  // Token sai: báo lỗi, không đăng nhập
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await c2.newPage();
  p2.on("pageerror", (e) => errors.push(String(e)));
  await p2.route("https://accounts.google.com/gsi/client", (r) => r.fulfill({ contentType: "text/javascript", body: fakeClient(`${token}x`) }));
  await p2.goto(`${baseUrl}/login`);
  await p2.locator('[data-testid="fake-google"]').waitFor({ timeout: 30000 });
  await p2.click('[data-testid="fake-google"]');
  await p2.locator('[data-testid="google-signin"] [role="alert"]').waitFor({ timeout: 15000 });
  check("token sai: báo lỗi, không đăng nhập", (await p2.evaluate(() => localStorage.getItem("pianoai.token"))) === null, await p2.locator('[data-testid="google-signin"] [role="alert"]').textContent());
  const overflow = await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  check("điện thoại: không tràn ngang", overflow);

  check("không lỗi JavaScript", errors.length === 0, errors.join(" | ").slice(0, 300));
  await browser.close();
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

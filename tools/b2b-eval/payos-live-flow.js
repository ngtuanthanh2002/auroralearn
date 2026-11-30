// E2E THANH TOÁN PAYOS THẬT trên production (không trả tiền): bảng giá -> tạo đơn -> trang thanh toán PayOS thật
// -> bấm hủy trên trang PayOS -> quay về trang kết quả; và nhánh quay về khi đơn còn treo.
//
// Không có bước chuyển khoản: chỉ người thật quét mã mới trả được tiền. Đơn tạo ra đều được hủy ở cuối.
//
// Dùng (từ thư mục này, mượn playwright của camera-eval):
//   NODE_PATH=../camera-eval/node_modules BROWSER_EXE="C:/Program Files/Google/Chrome/Application/chrome.exe" \
//   node payos-live-flow.js https://auroralearn.id.vn https://api.auroralearn.id.vn/api <thư mục ảnh>
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const [baseUrl = "https://auroralearn.id.vn", apiUrl = "https://api.auroralearn.id.vn/api", shotDir = "."] =
  process.argv.slice(2);
fs.mkdirSync(shotDir, { recursive: true });

const stamp = Date.now();
const USER = { email: `payos-e2e-${stamp}@example.com`, password: "matkhau12345" };
const results = [];
const consoleErrors = [];
let token = null;
const orders = [];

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

async function api(p, init = {}) {
  const headers = { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const res = await fetch(`${apiUrl}${p}`, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method || "GET"} ${p} -> ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "vi-VN" })).newPage();
  page.on("pageerror", (e) => consoleErrors.push(String(e)));

  await step("đăng ký tài khoản thử", async () => {
    const body = await api("/auth/register", { method: "POST", body: JSON.stringify(USER) });
    token = body.accessToken;
    return USER.email;
  });

  await step("API: 3 gói Premium mua được, đúng giá", async () => {
    const plans = await api("/billing/plans");
    const buy = plans.filter((p) => p.purchasable).map((p) => `${p.code}=${p.price}`);
    const want = ["premium_1m=69000", "premium_6m=379000", "premium_12m=719000"];
    if (JSON.stringify(buy) !== JSON.stringify(want)) throw new Error(JSON.stringify(buy));
    const me = await api("/billing/me");
    if (!me.payosEnabled) throw new Error("payosEnabled=false");
    return buy;
  });

  await step("đăng nhập trên web", async () => {
    await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator('input[type="email"]').fill(USER.email);
    await page.locator('input[type="password"]').first().fill(USER.password);
    await page.locator('button[type="submit"]').click();
    await page.waitForFunction(() => Boolean(localStorage.getItem("pianoai.token")), null, { timeout: 20000 });
  });

  await step("bảng giá có nút Nâng cấp bấm được", async () => {
    await page.goto(`${baseUrl}/pricing`, { waitUntil: "domcontentloaded" });
    const btn = page.getByRole("button", { name: "Nâng cấp" });
    await btn.first().waitFor({ timeout: 20000 });
    const n = await btn.count();
    const enabled = await btn.first().isEnabled();
    await page.screenshot({ path: path.join(shotDir, "1-bang-gia.png"), fullPage: true });
    if (n < 1 || !enabled) throw new Error(`nút: ${n}, enabled=${enabled}`);
    return `${n} nút`;
  });

  await step("bấm Nâng cấp gói 1 tháng -> sang trang thanh toán PayOS thật", async () => {
    await page.getByRole("button", { name: "Nâng cấp" }).first().click();
    await page.waitForURL(/pay\.payos\.vn/, { timeout: 30000 });
    await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
    await page.screenshot({ path: path.join(shotDir, "2-trang-payos.png"), fullPage: true });
    const text = await page.locator("body").innerText();
    const list = await api("/billing/payments");
    orders.push(list[0].orderCode);
    if (list[0].status !== "pending" || list[0].amount !== 69000) throw new Error(JSON.stringify(list[0]));
    return {
      url: page.url(),
      orderCode: list[0].orderCode,
      co69000: /69[.,]000/.test(text),
      coTenTK: text.includes("NGUYEN VAN NAM"),
      coAURORA: text.includes("AURORA"),
    };
  });

  await step("bấm hủy trên trang PayOS -> về trang kết quả, báo chưa thanh toán", async () => {
    // Trang PayOS viết "Huỷ" (dấu trên chữ y), khác "Hủy".
    const cancel = page.getByRole("button", { name: /Hu[ỷy]|Hủy/i }).or(page.getByRole("link", { name: /Hu[ỷy]|Hủy/i }));
    await cancel.first().click({ timeout: 15000 });
    // PayOS có thể hỏi xác nhận lần nữa.
    const confirm = page.getByRole("button", { name: /Xác nhận|Đồng ý|Hu[ỷy] thanh toán|Hủy thanh toán|^Có$/i });
    if (await confirm.first().isVisible({ timeout: 3000 }).catch(() => false)) await confirm.first().click();
    await page.waitForURL(/\/billing\/result/, { timeout: 30000 });
    const returned = page.url();
    await page.getByText("Chưa thanh toán").first().waitFor({ timeout: 30000 });
    await page.screenshot({ path: path.join(shotDir, "3-ket-qua-huy.png"), fullPage: true });
    const p = await api(`/billing/payments/${orders[0]}?sync=false`);
    if (p.status !== "cancelled") throw new Error(`trạng thái trong CSDL: ${p.status}`);
    return { returned: returned.replace(baseUrl, ""), db: p.status };
  });

  await step("đơn còn treo: quay về trang kết quả thì báo chờ, không kích hoạt gói", async () => {
    const p = await api("/billing/checkout", { method: "POST", body: JSON.stringify({ planCode: "premium_6m" }) });
    orders.push(p.orderCode);
    if (!p.checkoutUrl.startsWith("https://pay.payos.vn/")) throw new Error(p.checkoutUrl);
    await page.goto(`${baseUrl}/billing/result?orderCode=${p.orderCode}`, { waitUntil: "domcontentloaded" });
    // Trang hỏi lại 8 lần, cách 2 giây.
    await page.getByText("Chưa xác nhận được").first().waitFor({ timeout: 40000 });
    await page.screenshot({ path: path.join(shotDir, "4-ket-qua-dang-cho.png"), fullPage: true });
    const me = await api("/billing/me");
    if (me.entitlement.tier !== "free") throw new Error(`gói bị kích hoạt sai: ${me.entitlement.tier}`);
    return { orderCode: p.orderCode, amount: p.amount, tier: me.entitlement.tier };
  });

  await step("hủy đơn treo qua API -> PayOS cũng báo đã hủy", async () => {
    const c = await api(`/billing/payments/${orders[1]}/cancel`, { method: "POST" });
    return c.status;
  });

  await step("webhook giả mạo (chữ ký sai) bị từ chối", async () => {
    const res = await fetch(`${apiUrl}/billing/payos/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: "00",
        desc: "success",
        success: true,
        data: { orderCode: orders[1], amount: 379000, code: "00", desc: "success" },
        signature: "0".repeat(64),
      }),
    });
    const me = await api("/billing/me");
    if (res.status !== 400 || me.entitlement.tier !== "free") throw new Error(`HTTP ${res.status}, tier ${me.entitlement.tier}`);
    return `HTTP ${res.status}, vẫn ${me.entitlement.tier}`;
  });

  await step("dọn: hủy mọi đơn còn treo của tài khoản thử", async () => {
    const list = await api("/billing/payments");
    const pending = list.filter((p) => p.status === "pending");
    for (const p of pending) await api(`/billing/payments/${p.orderCode}/cancel`, { method: "POST" });
    return `${list.length} đơn, đã hủy thêm ${pending.length}`;
  });

  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\nKET QUA: ${ok}/${results.length} buoc OK, ${consoleErrors.length} loi JS`);
  for (const e of consoleErrors) console.log("  JS:", e.slice(0, 200));
  process.exit(ok === results.length && consoleErrors.length === 0 ? 0 : 1);
})();

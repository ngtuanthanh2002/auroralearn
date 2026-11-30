// E2E HẠN MỨC GÓI B2B (khách chốt 2026-11-17): một gói 5 giáo viên, mỗi giáo viên 20 học sinh.
//
// Đúng kịch bản khách cần demo: admin mở trường (mặc định 5/20), thêm 5 giáo viên thì giáo viên thứ 6 bị
// chặn; giáo viên tạo lớp, 20 học sinh vào bằng mã, học sinh thứ 21 nhập mã trên giao diện thì bị từ chối;
// giáo viên thấy "20/20" kèm cảnh báo; học sinh vào lớp được hưởng gói Education.
// Ảnh chụp từng màn hình ghi vào thư mục tham số thứ năm (mặc định ./shots-b2b-limits).
//
// Môi trường giống b2b-flow.js (xem README.md), không cần PayOS giả:
//   BROWSER_EXE=... NODE_PATH=D:/project/PianoAI/tools/camera-eval/node_modules \
//   node b2b-limits-flow.js http://localhost:3001 http://localhost:8011 admin@example.com admin-pass-123 [shotsDir]
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const [
  baseUrl = "http://localhost:3001",
  apiUrl = "http://localhost:8011",
  adminEmail = "admin@example.com",
  adminPassword = "admin-pass-123",
  shotsDir = "shots-b2b-limits",
] = process.argv.slice(2);

const stamp = Date.now();
const PASSWORD = "matkhau12345";
const teacherEmail = (i) => `gv${i}-${stamp}@example.com`;
const studentEmail = (i) => `hs${i}-${stamp}@example.com`;
const ORG_NAME = `Trường demo ${stamp}`;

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

async function api(p, options = {}, okStatuses = null) {
  const res = await fetch(`${apiUrl}/api${p}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const text = await res.text();
  if (okStatuses ? !okStatuses.includes(res.status) : !res.ok)
    throw new Error(`${p} -> HTTP ${res.status}: ${text.slice(0, 200)}`);
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function registerApi(email) {
  return (await api("/auth/register", { method: "POST", body: JSON.stringify({ email, password: PASSWORD }) })).body
    .accessToken;
}

async function loginUi(page, email, password) {
  await page.evaluate(() => localStorage.clear()).catch(() => undefined);
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForFunction(() => Boolean(localStorage.getItem("pianoai.token")), null, { timeout: 20000 });
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(shotsDir, `${name}.png`), fullPage: false });
}

(async () => {
  fs.mkdirSync(shotsDir, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

  let org = null;
  let room = null;
  const adminToken = (
    await api("/auth/login", { method: "POST", body: JSON.stringify({ email: adminEmail, password: adminPassword }) })
  ).body.accessToken;

  await step("Tạo sẵn 6 tài khoản giáo viên và 21 học sinh (API)", async () => {
    for (let i = 1; i <= 6; i++) await registerApi(teacherEmail(i));
    const tokens = [];
    for (let i = 1; i <= 21; i++) tokens.push(await registerApi(studentEmail(i)));
    return { teachers: 6, students: tokens.length };
  });

  await step("Admin mở trường trên giao diện, mặc định 5 giáo viên / 20 học sinh", async () => {
    await loginUi(page, adminEmail, adminPassword);
    await page.goto(`${baseUrl}/admin/orgs`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Thêm trường" }).click();
    await page.getByPlaceholder("Tên trường theo hợp đồng").fill(ORG_NAME);
    const tl = await page.getByLabel("Số giáo viên").inputValue();
    const spt = await page.getByLabel("Học sinh mỗi giáo viên").inputValue();
    if (tl !== "5" || spt !== "20") throw new Error(`mặc định sai: ${tl}/${spt}`);
    await page.getByRole("button", { name: "Mở tài khoản trường" }).click();
    const card = page.locator("article", { hasText: ORG_NAME });
    await card.waitFor({ timeout: 15000 });
    const quota = await card.getByTestId("org-teacher-quota").innerText();
    if (!quota.includes("0/5") || !quota.includes("20 học sinh")) throw new Error(quota);
    const list = (await api("/orgs", { headers: auth(adminToken) })).body;
    org = list.find((o) => o.name === ORG_NAME);
    return quota;
  });

  await step("Admin thêm 5 giáo viên, giáo viên thứ 6 bị chặn trên giao diện", async () => {
    const card = page.locator("article", { hasText: ORG_NAME });
    await card.getByRole("button", { name: "Thành viên" }).click();
    const emailBox = card.getByPlaceholder("giaovien@truong.edu.vn");
    for (let i = 1; i <= 5; i++) {
      await emailBox.fill(teacherEmail(i));
      await card.locator("select").selectOption("teacher");
      await card.getByRole("button", { name: "Thêm", exact: true }).click();
      await card.getByText(teacherEmail(i)).waitFor({ timeout: 10000 });
    }
    await card.getByTestId("org-teacher-quota").getByText("5/5").waitFor({ timeout: 10000 });
    await emailBox.fill(teacherEmail(6));
    await card.getByRole("button", { name: "Thêm", exact: true }).click();
    const err = page.getByText("Trường đã dùng hết 5 suất giáo viên của gói");
    await err.first().waitFor({ timeout: 10000 });
    await shot(page, "1-admin-giao-vien-thu-6-bi-chan");
    const members = (await api(`/orgs/${org.id}/members`, { headers: auth(adminToken) })).body;
    if (members.some((m) => m.email === teacherEmail(6))) throw new Error("giáo viên thứ 6 vẫn được thêm");
    return { teachers: members.filter((m) => m.role === "teacher").length };
  });

  await step("Giáo viên 1 tạo lớp trên giao diện, thấy hạn mức 0/20", async () => {
    await loginUi(page, teacherEmail(1), PASSWORD);
    await page.goto(`${baseUrl}/teach`, { waitUntil: "networkidle" });
    await page.locator("#class-name").fill("Piano cơ bản demo");
    await page.getByRole("button", { name: /Tạo lớp/ }).click();
    const quota = page.getByTestId("student-quota");
    await quota.getByText("0/20").waitFor({ timeout: 15000 });
    const t1 = (await api("/auth/login", { method: "POST", body: JSON.stringify({ email: teacherEmail(1), password: PASSWORD }) })).body.accessToken;
    room = (await api("/classes", { headers: auth(t1) })).body.teaching[0];
    return { joinCode: room.joinCode };
  });

  await step("20 học sinh vào lớp bằng mã (API)", async () => {
    for (let i = 1; i <= 20; i++) {
      const tok = (await api("/auth/login", { method: "POST", body: JSON.stringify({ email: studentEmail(i), password: PASSWORD }) })).body.accessToken;
      await api("/classes/join", { method: "POST", headers: auth(tok), body: JSON.stringify({ joinCode: room.joinCode }) });
    }
    return "20/20";
  });

  await step("Học sinh thứ 21 nhập mã trên giao diện thì bị từ chối", async () => {
    await loginUi(page, studentEmail(21), PASSWORD);
    await page.goto(`${baseUrl}/classes`, { waitUntil: "networkidle" });
    const input = page.getByPlaceholder("VD: K7M2QP");
    await input.fill(room.joinCode);
    await page.getByRole("button", { name: /Vào lớp/ }).first().click();
    await page.getByText("đã đủ 20 học sinh theo gói của trường").first().waitFor({ timeout: 10000 });
    await shot(page, "2-hoc-sinh-thu-21-bi-tu-choi");
    const tok = (await api("/auth/login", { method: "POST", body: JSON.stringify({ email: studentEmail(21), password: PASSWORD }) })).body.accessToken;
    const mine = (await api("/classes", { headers: auth(tok) })).body.studying;
    if (mine.length !== 0) throw new Error("học sinh 21 vẫn vào được lớp");
    return "bị chặn";
  });

  await step("Giáo viên thấy 20/20 và cảnh báo đã đủ (trang lớp và chi tiết lớp)", async () => {
    await loginUi(page, teacherEmail(1), PASSWORD);
    await page.goto(`${baseUrl}/teach`, { waitUntil: "networkidle" });
    const quota = page.getByTestId("student-quota");
    await quota.getByText("20/20").waitFor({ timeout: 15000 });
    await quota.getByText(/Đã đủ hạn mức/).waitFor();
    await shot(page, "3-giao-vien-20-tren-20");
    await page.goto(`${baseUrl}/teach/${room.id}`, { waitUntil: "networkidle" });
    const cq = page.getByTestId("class-quota");
    await cq.getByText(/20\/20/).waitFor({ timeout: 15000 });
    await cq.scrollIntoViewIfNeeded();
    await shot(page, "4-chi-tiet-lop-20-tren-20");
    return await cq.innerText();
  });

  await step("Học sinh vào lớp bằng mã được hưởng gói Education", async () => {
    const tok = (await api("/auth/login", { method: "POST", body: JSON.stringify({ email: studentEmail(1), password: PASSWORD }) })).body.accessToken;
    const me = (await api("/billing/me", { headers: auth(tok) })).body;
    if (me.entitlement.tier !== "education") throw new Error(JSON.stringify(me.entitlement));
    return me.entitlement.tier;
  });

  await step("Admin trang trường: giáo viên 1 hiện 20/20 học sinh", async () => {
    await loginUi(page, adminEmail, adminPassword);
    await page.goto(`${baseUrl}/admin/orgs`, { waitUntil: "networkidle" });
    const card = page.locator("article", { hasText: ORG_NAME });
    await card.getByRole("button", { name: "Thành viên" }).click();
    await card.locator("li", { hasText: teacherEmail(1) }).getByText("20/20 học sinh").waitFor({ timeout: 10000 });
    await shot(page, "5-admin-thanh-vien");
    return "ok";
  });

  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  // Lỗi 409 trên console là của chính các bước thử chặn, không phải lỗi thật.
  const realErrors = consoleErrors.filter((e) => !/409|Conflict/.test(e));
  console.log(`\n${ok}/${results.length} bước OK. Lỗi console khác 409: ${realErrors.length}`);
  for (const e of realErrors.slice(0, 10)) console.log("  ", e.slice(0, 200));
  process.exit(ok === results.length ? 0 : 1);
})();

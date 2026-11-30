// E2E LUỒNG KINH DOANH: gói cước, thanh toán PayOS (máy chủ giả) và mô hình trường học.
//
// Chạy trên trình duyệt thật, mỗi bước tự bắt lỗi nên một bước hỏng không làm dừng cả kịch bản.
// Cần: web dev ở :3000, API ở :8010 (đã trỏ PAYOS_BASE_URL sang máy chủ giả), fake_payos.py ở :8099.
//
// Dùng: BROWSER_EXE="C:/Program Files/Google/Chrome/Application/chrome.exe" \
//       node b2b-flow.js <baseUrl> <apiUrl> <adminEmail> <adminPassword>
const { chromium } = require("playwright");

const [
  baseUrl = "http://localhost:3000",
  apiUrl = "http://localhost:8010",
  adminEmail = "admin@example.com",
  adminPassword = "admin-pass-123",
  // Địa chỉ API đã nhúng sẵn trong bản web đang chạy. Khi API thử nghiệm nằm ở cổng khác (máy dev
  // đang chạy sẵn một API khác), trình duyệt được chuyển hướng từ địa chỉ này sang `apiUrl`.
  rewriteFrom = "",
] = process.argv.slice(2);

const stamp = Date.now();
const TEACHER = { email: `gv${stamp}@example.com`, password: "matkhau12345" };
const STUDENT = { email: `hs${stamp}@example.com`, password: "matkhau12345" };
const STUDENT2 = { email: `hs2${stamp}@example.com`, password: "matkhau12345" };
// Tài khoản không thuộc trường nào, dùng để thử phần chặn quyền.
const STRANGER = { email: `la${stamp}@example.com`, password: "matkhau12345" };

const results = [];
const consoleErrors = [];

async function step(name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, ms: Date.now() - t0, detail: detail ?? "" });
    console.log(`OK   ${name} (${Date.now() - t0} ms) ${JSON.stringify(detail ?? "")}`);
    return detail;
  } catch (e) {
    results.push({ name, ok: false, ms: Date.now() - t0, error: String(e.message || e).slice(0, 400) });
    console.log(`LOI  ${name}: ${String(e.message || e).slice(0, 400)}`);
    return null;
  }
}

async function api(path, options = {}) {
  const res = await fetch(`${apiUrl}/api${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

async function registerApi({ email, password }) {
  const body = await api("/auth/register", { method: "POST", body: JSON.stringify({ email, password }) });
  return body.accessToken;
}

async function loginUi(page, { email, password }) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  // Trang đăng nhập có cả nút chuyển tab tên "Đăng nhập": chỉ bấm nút gửi biểu mẫu.
  await page.locator('button[type="submit"]').click();
  await page.waitForFunction(() => Boolean(localStorage.getItem("pianoai.token")), null, { timeout: 20000 });
}

async function logoutUi(page) {
  await page.evaluate(() => {
    localStorage.removeItem("pianoai.token");
    localStorage.removeItem("pianoai.user");
  });
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  if (rewriteFrom && rewriteFrom !== apiUrl) {
    await context.route(`${rewriteFrom}/**`, (route) =>
      route.continue({ url: route.request().url().replace(rewriteFrom, apiUrl) }),
    );
    console.log(`(chuyển hướng ${rewriteFrom} -> ${apiUrl})`);
  }
  const page = await context.newPage();
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(`console: ${m.text().slice(0, 200)}`);
  });

  // --- Chuẩn bị tài khoản (qua API cho nhanh; phần cần kiểm tra là giao diện) ---
  await step("tạo 3 tài khoản", async () => {
    await registerApi(TEACHER);
    await registerApi(STUDENT);
    await registerApi(STUDENT2);
    await registerApi(STRANGER);
    return { gv: TEACHER.email, hs: STUDENT.email };
  });

  // --- Bảng giá xem được khi chưa đăng nhập ---
  await step("bảng giá hiện đủ giá khách chốt", async () => {
    await page.goto(`${baseUrl}/pricing`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.getByText("69.000 đ").first().waitFor({ timeout: 20000 });
    const text = await page.locator("main").innerText();
    for (const money of ["69.000 đ", "379.000 đ", "719.000 đ", "10.090.000 đ"]) {
      if (!text.includes(money)) throw new Error(`thiếu giá ${money}`);
    }
    return "đủ 4 mức giá";
  });

  // --- Admin mở trường và thêm thành viên ---
  let orgName = null;
  await step("admin mở tài khoản trường", async () => {
    await loginUi(page, { email: adminEmail, password: adminPassword });
    await page.goto(`${baseUrl}/admin/orgs`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Thêm trường" }).click();
    orgName = `Đại học FPT ${stamp}`;
    await page.getByPlaceholder("Trường Đại học FPT").fill(orgName);
    await page.getByRole("button", { name: "Mở tài khoản trường" }).click();
    await page.getByText(orgName).first().waitFor({ timeout: 20000 });
    return orgName;
  });

  await step("admin thêm giáo viên và 2 học sinh vào trường", async () => {
    await page.getByRole("button", { name: "Thành viên" }).first().click();
    const emailBox = page.getByPlaceholder("giaovien@truong.edu.vn");
    for (const [email, role] of [
      [TEACHER.email, "Giáo viên"],
      [STUDENT.email, "Học sinh"],
      [STUDENT2.email, "Học sinh"],
    ]) {
      await emailBox.fill(email);
      await page.getByLabel("Vai trò").selectOption({ label: role });
      await page.getByRole("button", { name: "Thêm", exact: true }).click();
      await page.getByText(email).first().waitFor({ timeout: 20000 });
    }
    return "3 thành viên";
  });

  // --- Giáo viên tạo lớp và giao bài ---
  let joinCode = null;
  let classUrl = null;
  await step("giáo viên được quyền dạy sau khi vào trường", async () => {
    await logoutUi(page);
    await loginUi(page, TEACHER);
    const me = await page.evaluate(async (base) => {
      const r = await fetch(`${base}/api/billing/me`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("pianoai.token")}` },
      });
      return r.json();
    }, apiUrl);
    if (me.entitlement.tier !== "education") throw new Error(`tier = ${me.entitlement.tier}`);
    if (me.entitlement.limits.canTeach !== true) throw new Error("canTeach = false");
    return { tier: me.entitlement.tier, org: me.entitlement.org?.name };
  });

  await step("giáo viên tạo lớp và nhận mã lớp", async () => {
    await page.goto(`${baseUrl}/teach`, { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Piano cơ bản K19").fill(`Lớp thử ${stamp}`);
    await page.getByRole("button", { name: "Tạo lớp" }).click();
    const card = page.locator("article", { hasText: `Lớp thử ${stamp}` }).first();
    await card.waitFor({ timeout: 20000 });
    joinCode = (await card.locator(".font-mono").innerText()).trim();
    if (!/^[A-Z0-9]{6}$/.test(joinCode)) throw new Error(`mã lớp lạ: ${joinCode}`);
    // Cả thẻ được phủ bởi một liên kết tuyệt đối (giống thẻ bài ở thư viện), chữ "Mở lớp" chỉ để nhìn.
    const href = await card.locator("a").first().getAttribute("href");
    if (!href || !href.startsWith("/teach/")) throw new Error(`liên kết lớp lạ: ${href}`);
    await page.goto(`${baseUrl}${href}`, { waitUntil: "domcontentloaded" });
    classUrl = page.url();
    return joinCode;
  });

  await step("giáo viên giao bài từ thư viện", async () => {
    await page.getByRole("button", { name: "Giao bài" }).click();
    await page.getByLabel("Tên bài giao").fill("Tuần 1: hai tay chậm");
    await page.getByLabel("Dặn dò cho học sinh").fill("Giữ đều phách, chú ý ngón 1.");
    await page.getByLabel("Điểm đạt").fill("80");
    await page.getByRole("button", { name: "Giao bài", exact: true }).last().click();
    await page.getByText("Tuần 1: hai tay chậm").first().waitFor({ timeout: 20000 });
    return "đã giao";
  });

  // --- Học sinh vào lớp và luyện ---
  await step("học sinh vào lớp bằng mã", async () => {
    await logoutUi(page);
    await loginUi(page, STUDENT);
    await page.goto(`${baseUrl}/classes`, { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("VD: K7M2QP").fill(joinCode);
    await page.getByRole("button", { name: "Vào lớp" }).click();
    await page.getByText("Tuần 1: hai tay chậm").first().waitFor({ timeout: 20000 });
    const text = await page.locator("main").innerText();
    if (!text.includes("Chưa đạt")) throw new Error("bài mới giao lẽ ra phải là Chưa đạt");
    return "đã vào lớp, thấy bài và trạng thái Chưa đạt";
  });

  await step("học sinh thứ hai vào lớp nhưng chưa luyện", async () => {
    await logoutUi(page);
    await loginUi(page, STUDENT2);
    await page.goto(`${baseUrl}/classes`, { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("VD: K7M2QP").fill(joinCode);
    await page.getByRole("button", { name: "Vào lớp" }).click();
    await page.getByText("Tuần 1: hai tay chậm").first().waitFor({ timeout: 20000 });
    await logoutUi(page);
    await loginUi(page, STUDENT);
    await page.goto(`${baseUrl}/classes`, { waitUntil: "domcontentloaded" });
    return "đã vào lớp";
  });

  await step("học sinh mở được bài được giao", async () => {
    const href = await page.getByRole("link", { name: "Luyện bài" }).first().getAttribute("href");
    if (!href || !href.startsWith("/learn/")) throw new Error(`liên kết lạ: ${href}`);
    if (!href.includes("mode=play")) throw new Error("thiếu tham số chế độ chấm điểm");
    return href;
  });

  await step("buổi tập đạt yêu cầu được ghi nhận tự động", async () => {
    // Gõ hết bài bằng MIDI giả đã được kịch bản khác kiểm tra (camera-eval/full-flow.js);
    // ở đây chỉ cần một buổi tập hợp lệ để xem phần ghi nhận bài giao có chạy không.
    const songId = await page.evaluate(async (base) => {
      const token = localStorage.getItem("pianoai.token");
      const list = await (await fetch(`${base}/api/classes/assignments/mine`, {
        headers: { Authorization: `Bearer ${token}` },
      })).json();
      return list[0]?.songId ?? null;
    }, apiUrl);
    if (!songId) throw new Error("không lấy được bài được giao");

    const song = await page.evaluate(
      async ([base, id]) => {
        const token = localStorage.getItem("pianoai.token");
        return (await fetch(`${base}/api/songs/${id}`, { headers: { Authorization: `Bearer ${token}` } })).json();
      },
      [apiUrl, songId],
    );

    const posted = await page.evaluate(
      async ([base, id, duration]) => {
        const token = localStorage.getItem("pianoai.token");
        const res = await fetch(`${base}/api/sessions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            songId: id,
            difficulty: "easy",
            mode: "play",
            tempoFactor: 1,
            hand: "both",
            inputSource: "midi",
            startedAt: new Date().toISOString(),
            durationSec: 40,
            rangeStart: 0,
            rangeEnd: duration,
            result: {
              overall: 91,
              noteAccuracy: 0.95,
              precision: 0.95,
              f1: 0.95,
              timing: { count: 10, meanOffset: 0.01, meanAbsOffset: 0.02, stdOffset: 0.01, driftSlope: 0, onTimeRatio: 0.9 },
            },
            noteEvents: [],
          }),
        });
        return res.ok ? res.json() : { error: await res.text() };
      },
      [apiUrl, songId, song.meta.durationSec],
    );
    if (!posted.assignmentsUpdated || posted.assignmentsUpdated.length === 0) {
      throw new Error(`buổi tập không khớp bài giao nào: ${JSON.stringify(posted).slice(0, 200)}`);
    }

    await page.goto(`${baseUrl}/classes`, { waitUntil: "domcontentloaded" });
    await page.getByText("Đã đạt").first().waitFor({ timeout: 20000 });
    return { assignmentsUpdated: posted.assignmentsUpdated.length };
  });

  // --- Giáo viên theo dõi ---
  await step("giáo viên thấy bảng theo dõi và ghi nhận xét", async () => {
    await logoutUi(page);
    await loginUi(page, TEACHER);
    await page.goto(classUrl, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Xem kết quả" }).click();
    await page.getByText("Đã đạt 1/2 học sinh").waitFor({ timeout: 20000 });
    const row = page.locator("tr", { hasText: STUDENT.email });
    const rowText = await row.innerText();
    if (!rowText.includes("Đạt")) throw new Error(`dòng học sinh không báo Đạt: ${rowText}`);
    await row.locator("input").fill("Tay trái còn chậm ở ô nhịp 3.");
    await row.getByRole("button", { name: "Lưu" }).click();
    await page.waitForTimeout(1500);

    const row2 = page.locator("tr", { hasText: STUDENT2.email });
    const row2Text = await row2.innerText();
    if (!row2Text.includes("Chưa luyện")) throw new Error(`học sinh chưa luyện phải hiện Chưa luyện: ${row2Text}`);
    return "bảng theo dõi đúng, đã ghi nhận xét";
  });

  await step("học sinh nhận được nhận xét", async () => {
    await logoutUi(page);
    await loginUi(page, STUDENT);
    await page.goto(`${baseUrl}/classes`, { waitUntil: "domcontentloaded" });
    await page.getByText("Tay trái còn chậm ở ô nhịp 3.").waitFor({ timeout: 20000 });
    return "thấy nhận xét";
  });

  // --- Thanh toán qua PayOS giả ---
  await step("học sinh nâng cấp gói qua PayOS", async () => {
    await page.goto(`${baseUrl}/pricing`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Nâng cấp" }).first().click();
    await page.waitForURL(/\/pay\/\d+/, { timeout: 30000 });
    return page.url();
  });

  await step("trả tiền xong quay về trang kết quả và gói được kích hoạt", async () => {
    await page.locator("#pay").click();
    await page.waitForURL(/\/billing\/result/, { timeout: 30000 });
    await page.getByText("Thanh toán thành công").waitFor({ timeout: 30000 });
    const body = await page.locator("main").innerText();
    if (!body.includes("premium_1m")) throw new Error("không thấy mã gói trong hóa đơn");
    return "đã kích hoạt";
  });

  await step("gói premium hiện trên bảng giá", async () => {
    await page.goto(`${baseUrl}/pricing`, { waitUntil: "domcontentloaded" });
    await page.getByText("Gói hiện tại:").waitFor({ timeout: 20000 });
    const text = await page.locator("main").innerText();
    if (!text.includes("Premium")) throw new Error(`gói hiện tại không phải Premium: ${text.slice(0, 200)}`);
    return "Premium";
  });

  await step("người ngoài lớp không xem được lớp", async () => {
    await logoutUi(page);
    await loginUi(page, STRANGER);
    await page.goto(classUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
    const text = await page.locator("main").innerText();
    if (!/không thuộc lớp|Chỉ giáo viên/i.test(text)) throw new Error(`lẽ ra phải bị chặn: ${text.slice(0, 200)}`);
    return "bị chặn đúng";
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

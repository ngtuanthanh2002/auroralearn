// E2E CÁC GÓI DỊCH VỤ (file "AURORA_Cac_goi_dich_vu_cap_nhat.docx" khách gửi 2026-11-19).
//
// Kiểm trên Chrome thật: bảng giá hiện đủ con số giới hạn của 5 gói, các khối giới hạn của 4 thẻ thẳng hàng,
// khách chưa đăng nhập không hỏi được trợ lý, tài khoản Free thấy 10 lượt dùng thử và bị báo không có lượt phân tích
// ở trang Thêm bài hát, admin cấp Pay-per-song thì trang Thêm bài hát báo còn 2 lượt, trang Tiến độ có công tắc nhắc
// luyện tập. Ảnh chụp ghi vào thư mục tham số thứ năm (mặc định ./shots-plans).
//
// Chạy (API + web như README.md, không cần PayOS giả):
//   BROWSER_EXE=... NODE_PATH=D:/project/PianoAI/tools/camera-eval/node_modules \
//   node plans-flow.js http://localhost:3000 http://localhost:8010 admin@example.com admin-pass-123 [shotsDir]
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const [
  baseUrl = "http://localhost:3000",
  apiUrl = "http://localhost:8010",
  adminEmail = "admin@example.com",
  adminPassword = "admin-pass-123",
  shotsDir = "shots-plans",
] = process.argv.slice(2);

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
}

async function api(method, p, token, body) {
  const res = await fetch(`${apiUrl}/api${p}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function signIn(page, token) {
  const me = await api("GET", "/auth/me", token);
  await page.goto(`${baseUrl}/`);
  await page.evaluate(
    ([t, u]) => {
      localStorage.setItem("pianoai.token", t);
      localStorage.setItem("pianoai.user", JSON.stringify(u));
    },
    [token, me.body],
  );
}

(async () => {
  fs.mkdirSync(shotsDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXE, headless: true });
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));

  // 1. Bảng giá, khách chưa đăng nhập
  await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Pay-per-song");
  const text = await page.innerText("main");
  for (const needle of ["15 lượt tải bài", "100 lượt hỏi trợ lý AI", "650 lượt hỏi", "1.300 lượt hỏi", "250 lượt tải bài", "10 lượt hỏi trợ lý AI dùng thử", "29.000", "50 lượt tải bài mỗi tháng", "Không có trợ lý AI", "Mỗi giáo viên tối đa 20 học sinh"]) {
    check(`Bảng giá có "${needle}"`, text.includes(needle));
  }
  // Hiệu ứng hiện dần (1,25 s, mỗi thẻ trễ khác nhau) chỉ chạy khi khối vào khung nhìn: cuộn hết trang rồi chờ xong mới đo.
  for (let y = 0; y < 4000; y += 400) {
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(2000);
  // Khối giới hạn của 4 thẻ cùng hàng (subgrid)
  const tops = await page.$$eval("article.card", (cards) =>
    cards.slice(0, 4).map((c) => {
      const box = [...c.querySelectorAll("p")].find((p) => p.textContent.trim() === "Giới hạn");
      return box ? Math.round(box.getBoundingClientRect().top) : null;
    }),
  );
  check("Khối 'Giới hạn' của 4 thẻ thẳng hàng", tops.length === 4 && tops.every((t) => t !== null && Math.abs(t - tops[0]) <= 1), JSON.stringify(tops));
  await page.screenshot({ path: path.join(shotsDir, "pricing-1440.png"), fullPage: true });

  // 2. Khách chưa đăng nhập mở trợ lý: không có ô nhập, có nút Đăng nhập
  const status = await api("GET", "/chat/status");
  if (status.body.enabled) {
    await page.click('button[aria-label="Mở trợ lý Aurora"]', { force: true });
    await page.waitForSelector("text=Đăng nhập để hỏi trợ lý");
    check("Khách chưa đăng nhập: trợ lý mời đăng nhập, không có ô nhập", (await page.$("#chat-input")) === null);
    await page.screenshot({ path: path.join(shotsDir, "chat-guest.png") });
  } else {
    check("Trợ lý đang tắt trên máy này (bỏ qua bước kiểm trợ lý)", true);
  }

  // 3. Tài khoản Free
  const email = `free-${Date.now()}@example.com`;
  const reg = await api("POST", "/auth/register", null, { email, password: "password123" });
  const token = reg.body.accessToken;
  await signIn(page, token);
  await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Gói hiện tại");
  const mine = await page.innerText("main");
  check("Free thấy 10 lượt hỏi dùng thử còn lại", /còn 10\/10 lượt hỏi dùng thử/.test(mine));
  await page.goto(`${baseUrl}/upload`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="upload-quota"]');
  const quota1 = await page.innerText('[data-testid="upload-quota"]');
  check("Trang Thêm bài hát: Free chưa có lượt phân tích", quota1.includes("Gói Free"), quota1);
  await page.screenshot({ path: path.join(shotsDir, "upload-free.png") });

  // 4. Admin cấp Pay-per-song -> còn 2 lượt
  const admin = (await api("POST", "/auth/login", null, { email: adminEmail, password: adminPassword })).body.accessToken;
  const g = await api("POST", "/billing/grant", admin, { email, planCode: "song_pack_1m" });
  check("Admin cấp Pay-per-song", g.status === 200, String(g.status));
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="upload-quota"]');
  const quota2 = await page.innerText('[data-testid="upload-quota"]');
  check("Sau khi có Pay-per-song: còn 2 lượt", quota2.includes("Còn 2 lượt"), quota2);

  // 5. Trang Tiến độ có công tắc nhắc luyện tập, bấm được
  await page.goto(`${baseUrl}/progress`, { waitUntil: "networkidle" });
  const sw = await page.waitForSelector('[data-testid="practice-reminders"] button[role="switch"]');
  const before = await sw.getAttribute("aria-checked");
  await sw.click();
  await page.waitForFunction(
    (b) => document.querySelector('[data-testid="practice-reminders"] button[role="switch"]').getAttribute("aria-checked") !== b,
    before,
  );
  const saved = await api("GET", "/billing/me", token);
  check("Tắt nhắc luyện tập lưu lên máy chủ", saved.body.practiceReminders === false);
  await page.screenshot({ path: path.join(shotsDir, "progress-reminder.png") });

  // 6. Điện thoại: bảng giá không tràn ngang
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  phone.on("pageerror", (e) => errors.push(String(e)));
  await phone.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle" });
  await phone.waitForSelector("text=Pay-per-song");
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("Bảng giá trên điện thoại không tràn ngang", overflow <= 0, `${overflow}px`);
  await phone.screenshot({ path: path.join(shotsDir, "pricing-390.png"), fullPage: true });

  check("Không có lỗi JavaScript", errors.length === 0, errors.join(" | "));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} bước OK`);
  process.exit(failed ? 1 : 0);
})();

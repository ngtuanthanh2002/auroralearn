// E2E cho yêu cầu khách 2026-10-05: "có 1 phần cho người dùng chấm điểm, đánh xong bài đó họ có trải nghiệm như nào để
// lấy làm bằng chứng cho độ hoàn thiện của sản phẩm".
// Kiểm tra trên Chrome thật: (1) người đã đăng nhập chơi HẾT bài mẫu ở chế độ Chờ nốt bằng bàn phím máy tính, hộp kết
// quả hiện hàng sao; (2) chấm sao, chọn thẻ, viết nhận xét, cho phép trích dẫn rồi gửi -> báo cảm ơn; (3) admin thấy
// đúng đánh giá đó trong trang Quản trị, kèm tên bài, chế độ và điểm buổi chơi; (4) file CSV xuất ra có nhận xét, không có
// email; (5) khách chưa đăng nhập cũng gửi được.
// Dùng: BROWSER_EXE=... ADMIN_EMAIL=... ADMIN_PASSWORD=... node feedback-test.js <baseUrl> <apiUrl> [songId]
const { chromium } = require("playwright");

const [baseUrl, apiUrl, songId = "demo-ode-to-joy"] = process.argv.slice(2);
const stamp = Date.now().toString(36);
const comment = `Kiểm thử tự động ${stamp}: nốt rơi dễ theo`;

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

/** Giống wait-mode-test.js: chữ phím trong dải "Đang chờ bạn nhấn: ... (phím I)" -> mã phím. */
function codesFromBanner(text) {
  const out = [];
  for (const m of text.matchAll(/\(phím ([^)]+)\)/g)) {
    const raw = m[1].trim();
    const shift = /^Shift /i.test(raw);
    const label = shift ? raw.slice(6).trim() : raw;
    const code = /^[A-Za-z]$/.test(label)
      ? `Key${label.toUpperCase()}`
      : /^[0-9]$/.test(label)
        ? `Digit${label}`
        : { ";": "Semicolon", "-": "Minus", "=": "Equal", "[": "BracketLeft", "]": "BracketRight" }[label];
    if (code) out.push({ code, shift });
  }
  return out;
}

async function api(path, init = {}) {
  const res = await fetch(`${apiUrl}/api${path}`, init);
  const text = await res.text();
  return { status: res.status, text, json: () => JSON.parse(text) };
}

/** Chơi hết bài ở chế độ Chờ nốt cho tới khi hộp kết quả (có hàng sao) hiện ra. */
async function playToEnd(page) {
  await page.goto(`${baseUrl}/learn/${songId}`, { waitUntil: "networkidle", timeout: 120000 });
  await page.getByRole("button", { name: "Chờ nốt", exact: true }).click();
  await page.mouse.click(5, 300);
  await page.locator('[data-testid="learn-start-overlay"] button').first().click();
  const banner = page.locator('[data-testid="learn-waiting"]');
  await banner.waitFor({ timeout: 30000 });
  const prompt = page.locator('[data-testid="feedback-prompt"]');
  for (let i = 0; i < 400; i++) {
    if (await prompt.isVisible().catch(() => false)) return true;
    const text = (await banner.innerText({ timeout: 1000 }).catch(() => "")) || "";
    for (const c of codesFromBanner(text)) {
      if (c.shift) await page.keyboard.down("Shift");
      await page.keyboard.down(c.code);
      await page.waitForTimeout(30);
      await page.keyboard.up(c.code);
      if (c.shift) await page.keyboard.up("Shift");
    }
    await page.waitForTimeout(120);
  }
  return prompt.isVisible().catch(() => false);
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXE,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const errors = [];
  const mk = async (viewport = { width: 1440, height: 1000 }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    return page;
  };

  // Người dùng mới, đăng nhập bằng token gắn sẵn vào localStorage (đăng nhập qua form đã có E2E riêng).
  const email = `fb-${stamp}@example.com`;
  const reg = await api("/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "password123" }),
  });
  check("đăng ký người dùng thử", reg.status === 201 || reg.status === 200, `HTTP ${reg.status}`);
  const token = reg.json().accessToken ?? reg.json().token;

  const user = await mk();
  await user.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await user.evaluate((t) => localStorage.setItem("pianoai.token", t), token);

  // 1) Chơi hết bài -> hộp kết quả có hàng sao.
  check("chơi hết bài, hộp kết quả có hàng chấm sao", await playToEnd(user));
  await user.waitForTimeout(1500); // chờ buổi tập lưu xong để đánh giá gắn đúng mã buổi tập

  // 2) Chấm sao + thẻ + nhận xét + cho trích dẫn.
  await user.locator('[data-testid="feedback-star-5"]').click();
  await user.getByRole("button", { name: "Nốt rơi dễ theo" }).click();
  await user.locator('[data-testid="feedback-comment"]').fill(comment);
  await user.getByLabel(/Cho phép Aurora trích dẫn/).check();
  await user.screenshot({ path: `feedback-dialog-${stamp}.png` });
  await user.locator('[data-testid="feedback-submit"]').click();
  const thanked = await user
    .getByText("Cảm ơn bạn đã đánh giá")
    .waitFor({ timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  check("gửi đánh giá xong thì báo cảm ơn", thanked);

  // 3) Admin thấy đánh giá.
  const login = await api("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }),
  });
  const adminToken = login.json().accessToken ?? login.json().token;
  const list = await api("/admin/feedback?limit=50", { headers: { Authorization: `Bearer ${adminToken}` } });
  const mine = list.status === 200 ? list.json().items.find((f) => f.comment === comment) : null;
  check(
    "API quản trị có đúng đánh giá, kèm bài, chế độ, điểm, mã buổi tập",
    !!mine && mine.rating === 5 && mine.tags.includes("notes_clear") && mine.allowQuote && mine.email === email &&
      mine.mode === "wait" && typeof mine.score === "number" && !!mine.songTitle,
    mine ? JSON.stringify({ rating: mine.rating, tags: mine.tags, mode: mine.mode, score: mine.score, song: mine.songTitle }) : `HTTP ${list.status}`,
  );

  const admin = await mk();
  await admin.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await admin.evaluate((t) => localStorage.setItem("pianoai.token", t), adminToken);
  await admin.goto(`${baseUrl}/admin`, { waitUntil: "networkidle", timeout: 120000 });
  const section = admin.locator('[data-testid="admin-feedback"]');
  await section.getByText(comment).waitFor({ timeout: 15000 }).catch(() => {});
  check("trang Quản trị hiện mục Đánh giá có nhận xét vừa gửi", (await section.getByText(comment).count()) === 1);
  await section.scrollIntoViewIfNeeded();
  await section.screenshot({ path: `feedback-admin-${stamp}.png` });

  // 4) CSV.
  const csv = await api("/admin/feedback.csv", { headers: { Authorization: `Bearer ${adminToken}` } });
  check("CSV có nhận xét và không có email người gửi", csv.status === 200 && csv.text.includes(comment) && !csv.text.includes(email));

  // 5) Khách chưa đăng nhập, màn hình điện thoại.
  const guest = await mk({ width: 390, height: 844 });
  check("khách chưa đăng nhập chơi hết bài trên màn hình điện thoại", await playToEnd(guest));
  await guest.locator('[data-testid="feedback-star-2"]').click();
  await guest.getByRole("button", { name: "Chấm chưa đúng" }).click();
  await guest.locator('[data-testid="feedback-submit"]').scrollIntoViewIfNeeded();
  await guest.screenshot({ path: `feedback-mobile-${stamp}.png` });
  await guest.locator('[data-testid="feedback-submit"]').click();
  check(
    "khách gửi được đánh giá",
    await guest.getByText("Cảm ơn bạn đã đánh giá").waitFor({ timeout: 10000 }).then(() => true).catch(() => false),
  );

  check("không có lỗi JavaScript", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error("FEEDBACK E2E ERROR:", e);
  process.exit(1);
});

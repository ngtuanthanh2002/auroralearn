// E2E luồng giảm rủi ro bản quyền (khách yêu cầu 19.09.26), chạy được trên production (không tạo job Kaggle):
//   1) Người dùng nhập MIDI: nút bị khóa tới khi tick cam kết; đề nghị công khai -> "chờ duyệt", khách chưa thấy bài.
//   2) Admin duyệt ở trang Quản trị -> bài vào thư viện chung.
//   3) Khách (chưa đăng nhập) không có nút tải file (máy chủ trả 403), gửi báo vi phạm qua hộp thoại.
//   4) Admin gỡ bài khỏi thư viện chung -> chủ bài thấy "Đã gỡ", không đề nghị lại được; khách không còn thấy bài.
//   5) Trang Điều khoản và liên kết ở chân trang. Cuối cùng chủ bài xóa bài thử.
// Dùng: BROWSER_EXE=... ADMIN_EMAIL=... ADMIN_PASSWORD=... node copyright-flow.js <baseUrl> <apiUrl> <file.mid> [thư mục ảnh]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const [baseUrl, apiUrl, midiPath, outDir = "."] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};
const title = `Kiem thu ban quyen ${Date.now()}`;

async function login(page, email, password, register = false) {
  await page.goto(`${baseUrl}/login${register ? "?tab=register" : ""}`, { waitUntil: "networkidle", timeout: 120000 });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(2500);
}

async function libraryCard(page) {
  await page.goto(`${baseUrl}/library`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  return page.locator("article", { hasText: title });
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const errors = [];
  const mk = async () => {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept(d.type() === "prompt" ? "Kiểm thử tự động" : undefined));
    return page;
  };
  const owner = await mk();
  const admin = await mk();
  const guest = await mk();

  // 1) Chủ bài nhập MIDI
  await login(owner, `cr${Date.now()}@aurora.local`, "matkhau123", true);
  await owner.goto(`${baseUrl}/upload`, { waitUntil: "networkidle" });
  const scoreCard = owner.locator("section", { hasText: "Nhập MIDI / MusicXML" });
  await scoreCard.locator('input[type="file"]').setInputFiles(path.resolve(midiPath));
  await scoreCard.locator("input").nth(1).fill(title);
  const importBtn = scoreCard.getByRole("button", { name: "Nhập bài" });
  check("nút Nhập bài bị khóa khi chưa tick cam kết", await importBtn.isDisabled());
  await scoreCard.getByText("Đề nghị đưa vào thư viện chung").click();
  await scoreCard.locator('[data-testid="rights-confirm"]').check();
  check("tick cam kết thì mở nút", await importBtn.isEnabled());
  await scoreCard.screenshot({ path: path.join(outDir, "upload-rights.png") });
  await importBtn.click();
  await owner.waitForTimeout(3000);
  check("báo đã gửi đề nghị công khai", (await scoreCard.getByText("Đã gửi đề nghị công khai").count()) === 1);
  let card = await libraryCard(owner);
  check("chủ bài thấy nhãn Chờ duyệt", (await card.getByText("Chờ duyệt").count()) === 1);
  check("khách chưa thấy bài chờ duyệt", (await (await libraryCard(guest)).count()) === 0);

  // 2) Admin duyệt
  await login(admin, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  await admin.goto(`${baseUrl}/admin`, { waitUntil: "networkidle" });
  const pending = admin.locator('[data-testid="pending-song"]', { hasText: title });
  check("admin thấy bài trong mục Đề nghị công khai, có ghi cam kết", (await pending.count()) === 1 && (await pending.innerText()).includes("đã cam kết"));
  await admin.locator("#moderation-title").scrollIntoViewIfNeeded();
  await admin.locator("section", { has: admin.locator("#moderation-title") }).screenshot({ path: path.join(outDir, "admin-pending.png") });
  await pending.getByRole("button", { name: "Duyệt công khai" }).click();
  await admin.waitForTimeout(1500);
  card = await libraryCard(guest);
  check("sau khi duyệt, khách thấy bài trong thư viện chung", (await card.count()) === 1);

  // 3) Khách: không tải được file, báo vi phạm
  check("khách không có nút tải file MIDI", (await card.getByTitle("Tải file MIDI").count()) === 0);
  const songId = ((await card.locator("a").first().getAttribute("href")) || "").split("/learn/")[1];
  const status = await guest.evaluate(async (u) => (await fetch(u)).status, `${apiUrl}/api/songs/${songId}/export.mid`);
  check("máy chủ chặn khách tải file MIDI (403)", status === 403, String(status));
  await card.getByTitle("Báo vi phạm bản quyền").click();
  const dlg = guest.getByRole("dialog");
  await dlg.getByLabel("Họ tên").fill("Người Kiểm Thử");
  await dlg.getByLabel("Email nhận kết quả").fill("kiemthu@aurora.local");
  await dlg.getByLabel("Tác phẩm bị vi phạm và lý do").fill("Đây là báo cáo kiểm thử tự động của hệ thống, không phải khiếu nại thật.");
  await dlg.screenshot({ path: path.join(outDir, "report-dialog.png") });
  await dlg.getByRole("button", { name: "Gửi báo cáo" }).click();
  await guest.waitForTimeout(1500);
  check("gửi báo vi phạm thành công", (await dlg.locator('[data-testid="report-done"]').count()) === 1);

  // 4) Admin gỡ bài
  await admin.goto(`${baseUrl}/admin`, { waitUntil: "networkidle" });
  const report = admin.locator('[data-testid="open-report"]', { hasText: title });
  check("admin thấy báo cáo kèm lý do", (await report.count()) === 1 && (await report.innerText()).includes("kiểm thử tự động"));
  await report.getByRole("button", { name: "Gỡ khỏi thư viện chung" }).click();
  await admin.waitForTimeout(1500);
  check("báo cáo rời khỏi danh sách đang mở", (await admin.locator('[data-testid="open-report"]', { hasText: title }).count()) === 0);
  check("khách không còn thấy bài đã gỡ", (await (await libraryCard(guest)).count()) === 0);
  card = await libraryCard(owner);
  check("chủ bài thấy nhãn Đã gỡ", (await card.getByText("Đã gỡ khỏi thư viện chung").count()) === 1);
  await owner.goto(`${baseUrl}/editor/${songId}`, { waitUntil: "networkidle" });
  await owner.waitForTimeout(1500);
  const removedBtn = owner.getByRole("button", { name: "Đã gỡ khỏi thư viện chung" });
  check("trình chỉnh sửa khóa nút công khai của bài đã gỡ", (await removedBtn.count()) === 1 && (await removedBtn.isDisabled()));

  // 5) Điều khoản + dọn bài thử
  await guest.goto(`${baseUrl}/dieu-khoan`, { waitUntil: "networkidle" });
  check("trang Điều khoản có mục Báo vi phạm", (await guest.locator("#bao-vi-pham").count()) === 1);
  check("chân trang có liên kết Điều khoản", (await guest.locator("footer").getByRole("link", { name: "Điều khoản sử dụng" }).count()) === 1);
  const token = await owner.evaluate(() => localStorage.getItem("pianoai.token"));
  const del = await owner.evaluate(
    async ([u, t]) => (await fetch(u, { method: "DELETE", headers: { Authorization: `Bearer ${t}` } })).status,
    [`${apiUrl}/api/songs/${songId}`, token],
  );
  check("dọn bài thử", del === 204, String(del));

  check("0 lỗi JavaScript", errors.length === 0, errors.join(" | "));
  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`${ok}/${results.length} OK`);
  process.exit(ok === results.length ? 0 : 1);
})();

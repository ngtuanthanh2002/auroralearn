// E2E cho phản hồi khách 19.09.26 đợt 4: "em có thử tải sheet nhạc để phân tích em cũng bấm theo hướng dẫn nhưng chưa
// nhảy qua các nốt tiếp theo ạ" (ảnh chụp còn dòng "Chế độ chờ: bài chỉ chạy tiếp khi bạn nhấn đúng nốt" - dòng đó chỉ
// hiện khi bài CHƯA chạy, tức là khách chưa bấm Bắt đầu, nút Bắt đầu thì ở thanh công cụ đã cuộn khỏi màn hình).
// Kiểm tra: (1) khi chưa chạy có nút Bắt đầu ngay giữa vùng nốt rơi; (2) nhấn một phím lúc chưa chạy thì chế độ chờ tự
// vào bài; (3) bấm đúng phím ghi trên dải "Đang chờ bạn nhấn" thì bài nhảy sang nốt tiếp theo, làm liên tiếp nhiều nốt.
// Dùng: BROWSER_EXE=... node wait-mode-test.js <baseUrl> [songId]
const { chromium } = require("playwright");

const [baseUrl, songId = "demo-ode-to-joy"] = process.argv.slice(2);

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

/** Chữ phím máy tính trong dải "Đang chờ bạn nhấn: Đô 4 (phím I)" -> ["KeyI"], "Shift H" -> ["Shift", "KeyH"]. */
function codesFromBanner(text) {
  const out = [];
  for (const m of text.matchAll(/\(phím ([^)]+)\)/g)) {
    const raw = m[1].trim();
    const shift = /^Shift /i.test(raw);
    const label = shift ? raw.slice(6).trim() : raw;
    const code =
      /^[A-Za-z]$/.test(label)
        ? `Key${label.toUpperCase()}`
        : /^[0-9]$/.test(label)
          ? `Digit${label}`
          : { ";": "Semicolon", "-": "Minus", "=": "Equal", "[": "BracketLeft", "]": "BracketRight" }[label];
    if (code) out.push({ code, shift });
  }
  return out;
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`${baseUrl}/learn/${songId}`, { waitUntil: "networkidle", timeout: 120000 });
  await page.getByRole("button", { name: "Chờ nốt", exact: true }).click();
  await page.waitForTimeout(200);

  // 1) Chưa chạy: có nút Bắt đầu ngay trong vùng nốt rơi (không phải cuộn lên thanh công cụ).
  const overlay = page.locator('[data-testid="learn-start-overlay"]');
  check("chưa chạy: có nút Bắt đầu ngay giữa vùng nốt rơi", (await overlay.count()) === 1);

  // 2) Nhấn một phím khi bài chưa chạy -> chế độ chờ tự vào bài.
  await page.mouse.click(5, 300); // mở âm thanh
  await page.keyboard.press("KeyQ");
  // Chờ tải xong mẫu âm rồi mới vào bài. Đo trên production 2026-09-20: lần đầu mất 8-12 giây nếu chưa tải trước file
  // mẫu, nên để hẳn 20 giây thay vì 3 giây (bản cũ báo FAIL oan).
  const started = await page
    .getByRole("button", { name: /Tạm dừng/ })
    .waitFor({ timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  check("nhấn một phím khi chưa chạy thì chế độ chờ tự vào bài", started);

  // 3) Bấm đúng phím ghi trên dải chờ -> nhảy sang nốt tiếp theo.
  const banner = page.locator('[data-testid="learn-waiting"]');
  await banner.waitFor({ timeout: 15000 });
  const seen = [];
  let advanced = 0;
  for (let i = 0; i < 8; i++) {
    const text = (await banner.innerText().catch(() => "")) || "";
    // Bài có nốt lặp lại (Ode to Joy: Fa Fa) nên phải so chỉ số nhóm, không so chữ.
    const group = await banner.getAttribute("data-group").catch(() => null);
    const codes = codesFromBanner(text);
    if (!codes.length) break;
    seen.push(text.replace(/\s+/g, " ").trim());
    for (const c of codes) {
      if (c.shift) await page.keyboard.down("Shift");
      await page.keyboard.down(c.code);
      await page.waitForTimeout(40);
      await page.keyboard.up(c.code);
      if (c.shift) await page.keyboard.up("Shift");
    }
    await page.waitForTimeout(260);
    const nextGroup = await banner.getAttribute("data-group").catch(() => null);
    if (nextGroup !== null && nextGroup !== group) advanced++;
  }
  check("dải chờ cho biết nốt và phím máy tính cần bấm", seen.length > 0, seen[0] ?? "");
  check("bấm đúng phím thì nhảy sang nốt tiếp theo (ít nhất 5 lần liên tiếp)", advanced >= 5, `nhảy ${advanced} lần, đã qua: ${seen.slice(0, 4).join(" | ")}`);

  check("không có lỗi JavaScript", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error("WAIT MODE E2E ERROR:", e);
  process.exit(1);
});

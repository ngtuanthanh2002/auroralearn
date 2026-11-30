// E2E cho phản hồi khách 19.09.26 đợt 4: "có phím [ ] hơi không nhạy, bấm liên tiếp từ Q-P thì oke mà qua phím đó là ngưng".
// Nguyên nhân khả dĩ nhất: bộ gõ tiếng Việt (Unikey, EVKey) đổi [ ] thành ư ơ rồi gửi vào trình duyệt dưới dạng ký tự
// Unicode, khi đó KeyboardEvent.code KHÔNG còn là "BracketLeft"/"BracketRight" nên bản cũ không ra nốt nào.
// Script gửi ĐÚNG loại sự kiện đó (code rỗng, key = "ư"/"ơ") vào trang thật rồi xem phím đàn có sáng không.
// Dùng: BROWSER_EXE=... node keyboard-ime-test.js <baseUrl>
const { chromium } = require("playwright");

const [baseUrl] = process.argv.slice(2);

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

/** Gửi keydown/keyup như bộ gõ tiếng Việt: không có `code`, chỉ có ký tự. */
const typeAsIme = (page, key, holdMs = 120) =>
  page.evaluate(
    async ([k, ms]) => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: "", bubbles: true }));
      await new Promise((r) => setTimeout(r, ms));
      const active = [...document.querySelectorAll('.piano-key[data-active="true"]')].map((e) => Number(e.dataset.midi));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: k, code: "", bubbles: true }));
      await new Promise((r) => setTimeout(r, 60));
      const after = [...document.querySelectorAll('.piano-key[data-active="true"]')].map((e) => Number(e.dataset.midi));
      return { active, after };
    },
    [key, holdMs],
  );

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle", timeout: 120000 });
  await page.mouse.click(5, 300); // một thao tác người dùng để mở âm thanh

  // 1) Cả hàng Q..] gõ bằng phím thật vẫn phải ra 12 nốt liên tiếp (không hồi quy).
  const real = [];
  for (const code of ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight"]) {
    await page.keyboard.down(code);
    await page.waitForTimeout(40);
    const a = await page.evaluate(() => [...document.querySelectorAll('.piano-key[data-active="true"]')].map((e) => Number(e.dataset.midi)));
    real.push(a.length === 1 ? a[0] : a);
    await page.keyboard.up(code);
    await page.waitForTimeout(30);
  }
  check("phím thật Q..] ra 12 phím trắng liên tiếp C3..Sol4", JSON.stringify(real) === JSON.stringify([48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67]), JSON.stringify(real));

  // 2) Bộ gõ tiếng Việt: "ư" phải ra Fa 4 (65), "ơ" ra Sol 4 (67), và phải nhả được.
  const u = await typeAsIme(page, "ư");
  check("bộ gõ tiếng Việt: ký tự ư ra nốt Fa 4 (phím [)", u.active.includes(65), JSON.stringify(u.active));
  check("ký tự ư nhả được khi buông phím", !u.after.includes(65), JSON.stringify(u.after));
  const o = await typeAsIme(page, "ơ");
  check("bộ gõ tiếng Việt: ký tự ơ ra nốt Sol 4 (phím ])", o.active.includes(67), JSON.stringify(o.active));

  // 3) Có nhắc người dùng chuyển bộ gõ.
  const imeHint = await page.locator('[data-testid="key-hints-ime"]').count();
  check("có nhắc bộ gõ tiếng Việt đang bật", imeHint === 1);

  // 3b) Chuyển bộ gõ về chữ E (phím [ về đúng code gốc) thì lời nhắc phải TỰ TẮT (user báo 2026-09-20:
  //     "hiện lên xong nó cứ ở đó khó chịu quá").
  await page.keyboard.down("BracketLeft");
  await page.waitForTimeout(60);
  await page.keyboard.up("BracketLeft");
  await page.waitForTimeout(150);
  const conNhac = await page.locator('[data-testid="key-hints-ime"]').count();
  check("chuyển bộ gõ về chữ E thì lời nhắc tự tắt", conNhac === 0);
  // Gõ lại bằng bộ gõ tiếng Việt thì lời nhắc quay lại.
  await typeAsIme(page, "ư");
  await page.waitForTimeout(150);
  check("bật bộ gõ tiếng Việt lại thì lời nhắc hiện lại", (await page.locator('[data-testid="key-hints-ime"]').count()) === 1);

  // 4) Bấm liên tiếp nhanh cả hàng bằng ký tự (kiểu khách gõ) không bị kẹt nốt.
  const stuck = await page.evaluate(async () => {
    for (const k of ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "ư", "ơ"]) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: "", bubbles: true }));
      await new Promise((r) => setTimeout(r, 25));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: k, code: "", bubbles: true }));
    }
    await new Promise((r) => setTimeout(r, 200));
    return [...document.querySelectorAll('.piano-key[data-active="true"]')].map((e) => Number(e.dataset.midi));
  });
  check("gõ nhanh cả hàng bằng ký tự: không phím nào kẹt", stuck.length === 0, JSON.stringify(stuck));

  check("không có lỗi JavaScript", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error("IME E2E ERROR:", e);
  process.exit(1);
});

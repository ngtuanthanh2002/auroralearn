// E2E trang /co-ban (Học cơ bản). Bản 2026-11-23 theo yêu cầu khách 22.11.26: bản đồ 7 bài khóa dần, hình minh họa
// (khuông nhạc OSMD, bàn tay, bàn phím nhỏ), chỉ tô phím cần bấm, câu đố nghe nốt, bài gõ nhịp, tiến độ lưu trên máy.
//   1) Mới vào: bài 1 mở, bài 2 trở đi khóa; bấm sai báo nốt đã bấm và nốt cần bấm; xong bài 1 -> mốc 1 xong, mốc 2 mở.
//   2) Câu đố nghe nốt chạy được; tải lại trang vẫn giữ tiến độ và tự mở bài 2.
//   3) Hình khuông nhạc của bước "Nốt trên khuông nhạc" vẽ được (OSMD ra SVG).
//   4) Bài hợp âm (mở bằng cách đặt sẵn tiến độ): G cùng lúc, Am lần lượt, đủ 3 hợp âm thì xong bài.
//   5) Bài gõ nhịp: gõ đúng mốc tiếng gõ -> đạt.
//   6) Bài hát đầu tiên: 15 nốt Ode to Joy -> xong, có liên kết sang bài đầy đủ.
//   7) Điện thoại 390px: không tràn ngang. Không lỗi JavaScript.
// Dùng: BROWSER_EXE=... node basics-test.js <baseUrl> <thư mục ảnh>
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const [baseUrl, outDir = "."] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};
// Bàn phím máy tính, nốt gốc C3: phím trắng theo thứ tự Q W E R T Y U I O P [ ] A S D F ...
const KEY = { C3: "KeyQ", D3: "KeyW", E3: "KeyE", F3: "KeyR", G3: "KeyT", C4: "KeyI", D4: "KeyO", E4: "KeyP", F4: "BracketLeft", G4: "BracketRight", A4: "KeyA", B4: "KeyS", C5: "KeyD", D5: "KeyF", E5: "KeyG" };
const tap = async (page, code) => {
  await page.keyboard.down(code);
  await page.waitForTimeout(60);
  await page.keyboard.up(code);
  await page.waitForTimeout(60);
};
const feedback = (page) => page.locator('[data-testid="lesson-feedback"]').innerText();
const nodeState = (page, i) => page.locator(`[data-testid="lesson-node-${i}"]`).getAttribute("data-state");
const setProgress = async (page, ids) => {
  await page.evaluate((v) => localStorage.setItem("pianoai.lessons.progress", JSON.stringify(v)), ids);
  await page.reload({ waitUntil: "networkidle" });
};

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${baseUrl}/co-ban`, { waitUntil: "networkidle", timeout: 120000 });
  await page.evaluate(() => localStorage.removeItem("pianoai.lessons.progress"));
  await page.reload({ waitUntil: "networkidle" });

  // --- 1: khóa dần + bài 1 ---
  check("bản đồ có 7 mốc", (await page.locator('[data-testid^="lesson-node-"]').count()) === 7);
  check("mới vào: bài 1 mở, bài 2 và 3 khóa", (await nodeState(page, 0)) === "open" && (await nodeState(page, 1)) === "locked" && (await nodeState(page, 2)) === "locked");
  check("mốc khóa không bấm được", await page.locator('[data-testid="lesson-node-1"]').isDisabled());
  const hoverDots = await page.locator('.piano-key [data-testid="finger-badge"]').count();
  const guided = await page.locator('.piano-key[data-guide="true"]').count();
  check("bàn phím thực hành chỉ tô 1 phím cần bấm, không còn chấm minh họa", hoverDots === 0 && guided === 1, `chấm ${hoverDots}, phím gợi ý ${guided}`);

  await tap(page, KEY.E4); // sai: cần Đô
  const wrong = await feedback(page);
  check("bấm sai báo nốt đã bấm và nốt cần bấm", wrong.includes("Mi") && wrong.includes("cần bấm") && wrong.includes("Đô"), wrong);
  for (const n of ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"]) await tap(page, KEY[n]);
  const f1 = await feedback(page);
  check("bài 1: Đô Rê Mi Fa Sol La Si Đô -> hoàn thành", f1.includes("Hoàn thành"), f1);
  await page.waitForTimeout(300);
  check("nhả phím thì phím hết sáng (không kẹt)", (await page.locator('.piano-key[data-active="true"]').count()) === 0);
  check("xong bài 1: mốc 1 xong, mốc 2 mở, mốc 3 vẫn khóa", (await nodeState(page, 0)) === "done" && (await nodeState(page, 1)) === "open" && (await nodeState(page, 2)) === "locked");
  check("huy hiệu đã hoàn thành hiện", (await page.locator('[data-testid="lesson-done-badge"]').count()) === 1);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pianoai.lessons.progress") || "[]"));
  check("tiến độ lưu trên máy", JSON.stringify(saved) === JSON.stringify(["ten-not"]), JSON.stringify(saved));
  await page.screenshot({ path: path.join(outDir, "co-ban-1.png"), fullPage: true });

  // --- 2: câu đố ---
  await page.locator('[data-testid="quiz-start"]').click();
  await page.waitForSelector('[data-testid="quiz-panel"]');
  check("câu đố mở: nốt 1/3", (await page.locator('[data-testid="quiz-panel"]').innerText()).includes("Nốt 1/3"));
  await tap(page, KEY.C4);
  const fq = await feedback(page);
  check("trả lời câu đố có nhận xét đúng/sai kèm tên nốt", fq.includes("Đúng, đó là") || fq.includes("nốt vừa phát là"), fq);
  await page.getByRole("button", { name: "Thoát câu đố" }).click();

  await page.reload({ waitUntil: "networkidle" });
  check("tải lại: mốc 1 vẫn xong", (await nodeState(page, 0)) === "done");
  const title = await page.locator("#ly-thuyet").innerText();
  check("tải lại tự mở bài 2 (bài chưa xong đầu tiên)", title.includes("Số ngón tay"), title);
  check("bài 2 bước 1: hình bàn tay", (await page.locator('[data-testid="lesson-figure"]').getAttribute("data-kind")) === "hand");

  // --- 3: khuông nhạc OSMD ---
  await page.locator('[data-testid="lesson-node-0"]').click();
  await page.getByRole("button", { name: /Nốt trên khuông nhạc/ }).click();
  await page.waitForSelector('[data-testid="staff-figure"][data-status="ready"]', { timeout: 60000 });
  const svgCount = await page.locator('[data-testid="staff-figure"] svg').count();
  check("khuông nhạc vẽ ra SVG", svgCount >= 1, `${svgCount} svg`);
  await page.screenshot({ path: path.join(outDir, "co-ban-staff.png"), fullPage: true });

  // --- 4: hợp âm (mở sẵn 4 bài đầu) ---
  await setProgress(page, ["ten-not", "so-ngon", "tay-trai", "phim-den"]);
  check("đặt sẵn 4 bài xong: mốc 5 (hợp âm) mở, mốc 6 khóa", (await nodeState(page, 4)) === "open" && (await nodeState(page, 5)) === "locked");
  check("tự mở bài hợp âm", (await page.locator("#ly-thuyet").innerText()).includes("Hợp âm ba"));
  await page.getByRole("button", { name: "G", exact: true }).click();
  await page.keyboard.down(KEY.G4);
  await page.keyboard.down(KEY.B4);
  await page.keyboard.down(KEY.D5);
  await page.waitForTimeout(100);
  const fg = await feedback(page);
  await page.keyboard.up(KEY.G4);
  await page.keyboard.up(KEY.B4);
  await page.keyboard.up(KEY.D5);
  check("hợp âm G bấm cùng lúc -> đúng, báo 1/3", fg.includes("Đúng hợp âm Sol trưởng (G)") && fg.includes("1/3"), fg);
  await page.screenshot({ path: path.join(outDir, "co-ban-chord.png"), fullPage: true });
  await page.getByRole("button", { name: "Am", exact: true }).click();
  for (const n of ["A4", "C5", "E5"]) await tap(page, KEY[n]);
  const fa = await feedback(page);
  check("hợp âm Am bấm lần lượt -> đúng, báo 2/3", fa.includes("Đúng hợp âm La thứ (Am)") && fa.includes("2/3"), fa);
  await page.getByRole("button", { name: "C", exact: true }).click();
  for (const n of ["C4", "E4", "G4"]) await tap(page, KEY[n]);
  await page.waitForTimeout(200);
  check("đủ 3 hợp âm -> bài hợp âm xong, mốc 6 mở", (await nodeState(page, 4)) === "done" && (await nodeState(page, 5)) === "open");

  // --- 5: gõ nhịp ---
  await page.locator('[data-testid="lesson-node-5"]').click();
  check("bài nhịp có bài tập gõ nhịp", (await page.locator('[data-testid="rhythm-exercise"]').count()) === 1);
  await tap(page, KEY.C4); // bật âm thanh
  await page.waitForFunction(() => !document.querySelector('[data-testid="rhythm-start"]').disabled, null, { timeout: 30000 });
  // Bấm Bắt đầu rồi gõ đúng mốc: start = lúc bấm + 0,4 s; phách gõ thứ i ở start + (4 + i) * 0,75 s (80 BPM, 4 phách đếm vào).
  await page.evaluate(() => {
    document.querySelector('[data-testid="rhythm-start"]').click();
    const t0 = performance.now();
    const press = () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyI", key: "i", bubbles: true }));
      setTimeout(() => window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyI", key: "i", bubbles: true })), 60);
    };
    for (let i = 0; i < 8; i++) {
      const at = t0 + 400 + (4 + i) * 750 + 15;
      setTimeout(press, Math.max(0, at - performance.now()));
    }
  });
  await page.waitForFunction(() => (document.querySelector('[data-testid="lesson-feedback"]')?.textContent || "").includes("phách"), null, { timeout: 20000 });
  const fr = await feedback(page);
  check("gõ đúng 8 mốc -> đạt", fr.includes("Đạt") && fr.includes("8/8"), fr);
  check("bài nhịp xong -> mốc 7 mở", (await nodeState(page, 5)) === "done" && (await nodeState(page, 6)) === "open");

  // --- 6: bài hát đầu tiên ---
  await page.locator('[data-testid="lesson-node-6"]').click();
  for (const n of ["E4", "E4", "F4", "G4", "G4", "F4", "E4", "D4", "C4", "C4", "D4", "E4", "E4", "D4", "D4"]) await tap(page, KEY[n]);
  const f7 = await feedback(page);
  check("Ode to Joy 15 nốt -> hoàn thành", f7.includes("Hoàn thành"), f7);
  check("hết lộ trình: liên kết sang bài Ode to Joy đầy đủ", (await page.getByRole("link", { name: /Tập trọn bài Ode to Joy/ }).count()) === 1);
  check("đủ 7/7 bài", (await page.locator('[data-testid="lesson-progress-count"]').innerText()).includes("7/7"));
  await page.screenshot({ path: path.join(outDir, "co-ban-done.png"), fullPage: true });

  // --- 7: điện thoại ---
  const mobile = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await mobile.goto(`${baseUrl}/co-ban`, { waitUntil: "networkidle" });
  const over = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check("điện thoại: không tràn ngang", !over);
  await mobile.screenshot({ path: path.join(outDir, "co-ban-mobile.png"), fullPage: true });

  check("không có lỗi JavaScript", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error("BASICS E2E ERROR:", e);
  process.exit(1);
});

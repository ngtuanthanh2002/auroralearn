// E2E cho yêu cầu khách 2026-11-27: "muốn có lộ trình học kiểu sẽ học tay phải đàn nốt trước, sau đó chọn học tay
// trái học hợp âm, rồi kết hợp cả 2 tay, lúc này các phím đàn rơi xuống của cả 2 tay cùng 1 lúc".
// Chơi trọn bài ở chế độ Chờ nốt bằng bàn phím máy tính (bấm đúng phím ghi trên dải "Đang chờ bạn nhấn") qua đủ 3 bước:
// tay phải -> nút "Sang bước 2" -> tay trái (tên hợp âm hiện trên vùng nốt rơi) -> ghép hai tay; tải lại trang thì tiến
// độ còn nguyên. Kiểm thêm: lượt lặp một ô nhịp không tính, và chơi dở rồi Kết thúc không qua bước.
// Dùng: BROWSER_EXE=... node hand-path-test.js <baseUrl> [songId]
const { chromium } = require("playwright");

const [baseUrl, songId = "demo-ode-to-joy"] = process.argv.slice(2);

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};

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

/** Chơi theo dải chờ cho tới khi hiện bảng kết quả (hoặc hết `maxGroups` nhóm nốt). Trả số nhóm đã chơi. */
async function playThrough(page, maxGroups = 400) {
  const banner = page.locator('[data-testid="learn-waiting"]');
  const dialog = page.locator('[data-testid="path-outcome"]');
  let groups = 0;
  for (let i = 0; i < maxGroups; i++) {
    if (await dialog.count()) break;
    const text = (await banner.innerText({ timeout: 4000 }).catch(() => "")) || "";
    const codes = codesFromBanner(text);
    if (!codes.length) {
      await page.waitForTimeout(150);
      continue;
    }
    // Nhóm nhiều nốt (hai tay): nhấn giữ tất cả rồi mới nhả, như bấm hợp âm thật.
    for (const c of codes) {
      if (c.shift) await page.keyboard.down("Shift");
      await page.keyboard.down(c.code);
      if (c.shift) await page.keyboard.up("Shift");
    }
    await page.waitForTimeout(40);
    for (const c of codes) await page.keyboard.up(c.code);
    groups++;
    await page.waitForTimeout(120);
  }
  await dialog.waitFor({ timeout: 15000 }).catch(() => {});
  return groups;
}

async function startRun(page) {
  await page.locator('[data-testid="learn-start-overlay"] button').first().click();
  await page.getByRole("button", { name: /Tạm dừng/ }).waitFor({ timeout: 20000 });
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE, args: ["--autoplay-policy=no-user-gesture-required"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // Người mới: xóa tiến độ cũ MỘT lần (addInitScript sẽ xóa cả lúc tải lại trang). Tắt Hợp âm một chạm: nốt tự kêu
  // không tính là nốt đúng nên bật nó thì không qua được bước tay trái (bảng kết quả có nhắc, kiểm riêng bên dưới).
  await page.goto(`${baseUrl}/library`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith("pianoai.learn.path.")) localStorage.removeItem(k);
    localStorage.setItem("pianoai.learn.chordAssist", "0");
  });

  await page.goto(`${baseUrl}/learn/${songId}`, { waitUntil: "networkidle", timeout: 120000 });
  const bar = page.locator('[data-testid="hand-path"]');
  check("có thanh lộ trình 3 bước", (await bar.count()) === 1);
  check("người mới: mở bài là vào bước 1 tay phải", (await page.locator('[data-testid="hand-path-right"]').getAttribute("aria-pressed")) === "true");
  check("bước 1 có nhãn Tiếp theo", /Tiếp theo/.test(await page.locator('[data-testid="hand-path-right"]').innerText()));
  check("không còn ô Tay trùng chức năng", (await page.getByText("Tay", { exact: true }).count()) === 0);
  await page.getByRole("button", { name: "Chờ nốt", exact: true }).click();
  await page.mouse.click(5, 300);

  // Lặp một ô nhịp: không tính vào lộ trình.
  await page.getByRole("button", { name: /Lặp ô nhịp hiện tại/ }).click();
  await startRun(page);
  // Lặp ô nhịp quay vòng mãi, không tự ra bảng kết quả: chơi vài nhóm rồi Kết thúc.
  await playThrough(page, 6);
  await page.getByRole("button", { name: /Kết thúc/ }).first().click();
  const loopText = await page.locator('[data-testid="path-outcome"]').innerText({ timeout: 10000 }).catch(() => "");
  check("lượt lặp một ô nhịp không tính vào lộ trình", /chưa tính vào lộ trình/.test(loopText), loopText.replace(/\s+/g, " ").slice(0, 90));
  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  await page.getByRole("button", { name: "Bỏ lặp" }).click();

  // Chơi dở 3 nhóm rồi Kết thúc: không qua bước.
  await startRun(page);
  await playThrough(page, 3);
  await page.getByRole("button", { name: /Kết thúc/ }).first().click();
  await page.locator('[data-testid="path-outcome"]').waitFor({ timeout: 10000 });
  const partial = await page.locator('[data-testid="path-outcome"]').innerText();
  check("chơi dở rồi Kết thúc không qua bước", /Cần 80 điểm/.test(partial), partial.replace(/\s+/g, " ").slice(0, 110));
  await page.getByRole("button", { name: "Đóng", exact: true }).click();

  // Bước 1: tay phải trọn bài.
  await startRun(page);
  const g1 = await playThrough(page);
  const out1 = await page.locator('[data-testid="path-outcome"]').innerText().catch(() => "");
  check("bước 1 tay phải: chơi trọn bài thì đạt", /Đạt bước 1/.test(out1), `${g1} nhóm nốt`);
  const go2 = page.locator('[data-testid="path-go-next"]');
  check("có nút sang bước 2", /Sang bước 2/.test((await go2.innerText().catch(() => "")) || ""));
  await go2.click();
  check("bấm nút thì chuyển sang tay trái", (await page.locator('[data-testid="hand-path-left"]').getAttribute("aria-pressed")) === "true");
  check("bước 1 có dấu đạt, đếm 1/3", (await page.locator('[data-testid="hand-path-right"]').getAttribute("data-passed")) === "1" && /1\/3/.test(await page.locator('[data-testid="hand-path-count"]').innerText()));

  // Bước 2: tay trái, có tên hợp âm.
  await startRun(page);
  const chord = await page.locator('[data-testid="current-chord"]').waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  check("bước 2: tên hợp âm hiện trên vùng nốt rơi", chord, chord ? (await page.locator('[data-testid="current-chord"]').innerText()).replace(/\s+/g, " ") : "");
  const g2 = await playThrough(page);
  const out2 = await page.locator('[data-testid="path-outcome"]').innerText().catch(() => "");
  check("bước 2 tay trái: chơi trọn bài thì đạt", /Đạt bước 2/.test(out2), `${g2} nhóm nốt`);
  await page.locator('[data-testid="path-go-next"]').click();
  check("chuyển sang ghép hai tay", (await page.locator('[data-testid="hand-path-both"]').getAttribute("aria-pressed")) === "true");

  // Bước 3: hai tay, nốt của cả hai tay rơi cùng lúc (có nhóm phải nhấn nhiều nốt).
  await startRun(page);
  let multi = false;
  for (let i = 0; i < 40 && !multi; i++) {
    multi = /Nhấn cùng lúc/.test((await page.locator('[data-testid="learn-waiting"]').innerText().catch(() => "")) || "");
    if (!multi) {
      const codes = codesFromBanner((await page.locator('[data-testid="learn-waiting"]').innerText().catch(() => "")) || "");
      for (const c of codes) await page.keyboard.down(c.code);
      await page.waitForTimeout(40);
      for (const c of codes) await page.keyboard.up(c.code);
      await page.waitForTimeout(120);
    }
  }
  check("bước 3: có lúc phải nhấn nốt của hai tay cùng lúc", multi);
  const g3 = await playThrough(page);
  const out3 = await page.locator('[data-testid="path-outcome"]').innerText().catch(() => "");
  check("bước 3 hai tay: đạt và báo xong cả ba bước", /xong cả ba bước/.test(out3), `${g3} nhóm nốt`);
  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  check("đếm 3/3 bước", /3\/3/.test(await page.locator('[data-testid="hand-path-count"]').innerText()));

  // Tải lại: tiến độ còn, đã xong cả ba bước thì mở ở Hai tay.
  await page.reload({ waitUntil: "networkidle" });
  check("tải lại trang: tiến độ còn 3/3", /3\/3/.test(await page.locator('[data-testid="hand-path-count"]').innerText()));
  check("tải lại trang: mở ở bước Hai tay", (await page.locator('[data-testid="hand-path-both"]').getAttribute("aria-pressed")) === "true");

  // Hợp âm một chạm bật ở bước tay trái mà chưa đạt: bảng kết quả nói rõ lý do.
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith("pianoai.learn.path.")) localStorage.removeItem(k);
    localStorage.setItem("pianoai.learn.chordAssist", "1");
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.locator('[data-testid="hand-path-left"]').click();
  await page.getByRole("button", { name: "Chờ nốt", exact: true }).click();
  await page.mouse.click(5, 300);
  await startRun(page);
  await playThrough(page, 4);
  await page.getByRole("button", { name: /Kết thúc/ }).first().click();
  const assistText = await page.locator('[data-testid="path-outcome"]').innerText({ timeout: 10000 }).catch(() => "");
  check("bật Hợp âm một chạm mà chưa đạt: có lời giải thích", /Hợp âm một chạm đang bật/.test(assistText));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  await page.locator('[data-testid="hand-path"]').screenshot({ path: "hand-path-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "hand-path-desktop.png" });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("không tràn ngang", overflow <= 0, `${overflow}px`);

  check("0 lỗi JavaScript", errors.length === 0, errors.join(" | ").slice(0, 200));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})();

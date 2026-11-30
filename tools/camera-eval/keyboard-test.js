// E2E bàn phím máy tính (phản hồi khách 19.09.26):
//   1) /play 3 quãng tám: phím CHỮ (hàng Q rồi A) = 22 phím trắng, phím SỐ = phím đen, Shift + H/J/K = 3 phím đen cao
//      nhất -> 37 nốt KHÁC NHAU phủ đủ C3..C6; phím chữ chỉ ra phím trắng, phím số chỉ ra phím đen (khách yêu cầu).
//   2) Chữ phím máy tính in trên từng phím đàn (37 phím có chữ; Đô 6 là ";").
//   3) Hai tay cùng lúc: giữ Q (tay trái) và D (tay phải) -> hai phím cùng sáng.
//   4) /learn: có hướng dẫn chơi hai tay; bấm "chỉ tập tay phải" thì chuyển sang tay phải.
//   5) /learn đàn tranh: chữ phím in trên làn; gõ Q làm sáng làn đầu tiên.
// Dùng: BROWSER_EXE=... node keyboard-test.js <baseUrl> <thư mục ảnh>
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const [baseUrl, outDir = "."] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

const WHITE = ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight",
  "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon"];
const BLACK = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"];
const CODES = [...WHITE.map((c) => [c, false]), ...BLACK.map((c) => [c, false]), ["KeyH", true], ["KeyJ", true], ["KeyK", true]];
const isBlack = (m) => [1, 3, 6, 8, 10].includes(m % 12);

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};
const activeMidis = (page, sel = ".piano-key") =>
  page.evaluate((s) => [...document.querySelectorAll(`${s}[data-active="true"]`)].map((k) => Number(k.dataset.midi)), sel);

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1-3) /play
  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle", timeout: 120000 });
  await page.mouse.click(5, 300); // bật âm thanh (cần một thao tác người dùng)
  const got = [];
  for (const [code, shift] of CODES) {
    if (shift) await page.keyboard.down("Shift");
    await page.keyboard.down(code);
    await page.waitForTimeout(40);
    const a = await activeMidis(page);
    got.push({ code, shift, midi: a.length === 1 ? a[0] : a });
    await page.keyboard.up(code);
    if (shift) await page.keyboard.up("Shift");
    await page.waitForTimeout(30);
  }
  const midis = got.map((g) => g.midi);
  const unique = new Set(midis.filter((m) => typeof m === "number"));
  const expected = Array.from({ length: 37 }, (_, i) => 48 + i);
  check("37 phím ra 37 nốt khác nhau, phủ đủ C3..C6", unique.size === 37 && expected.every((m) => unique.has(m)), JSON.stringify(got.filter((g) => typeof g.midi !== "number")));
  const lettersWhite = got.filter((g) => !g.shift && WHITE.includes(g.code)).every((g) => typeof g.midi === "number" && !isBlack(g.midi));
  const digitsBlack = got.filter((g) => BLACK.includes(g.code)).every((g) => typeof g.midi === "number" && isBlack(g.midi));
  check("phím chữ chỉ ra phím trắng, phím số chỉ ra phím đen", lettersWhite && digitsBlack);
  check("3 phím trắng bên phải (La 5, Si 5, Đô 6) gõ được", [81, 83, 84].every((m) => unique.has(m)));

  const hints = await page.evaluate(() => [...document.querySelectorAll('[data-testid="key-hint"]')].map((h) => h.textContent));
  const c6 = await page.evaluate(() => document.querySelector('.piano-key[data-midi="84"] [data-testid="key-hint"]')?.textContent ?? null);
  check("chữ phím máy tính in trên 37 phím đàn", hints.length === 37 && c6 === ";", `${hints.length} chữ, Đô 6 = ${c6}`);
  await page.locator(".piano-key").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(outDir, "play-hints.png") });

  await page.keyboard.down("KeyQ");
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(80);
  const both = await activeMidis(page);
  await page.keyboard.up("KeyQ");
  await page.keyboard.up("KeyD");
  check("hai tay cùng lúc: Q (Đô 3) và D (Đô 5) cùng sáng", both.includes(48) && both.includes(72), JSON.stringify(both));

  // 4) /learn piano
  await page.goto(`${baseUrl}/learn/demo-ode-to-joy`, { waitUntil: "networkidle", timeout: 120000 });
  const hint = await page.locator('[data-testid="two-hands-hint"]').count();
  check("/learn: có hướng dẫn chơi hai tay", hint === 1);
  await page.getByRole("button", { name: "chỉ tập tay phải" }).click();
  await page.waitForTimeout(200);
  const rightOn = await page.getByRole("button", { name: "Phải", exact: true }).getAttribute("class");
  const hintAfter = await page.locator('[data-testid="two-hands-hint"]').count();
  check("bấm 'chỉ tập tay phải' thì chọn tay Phải (máy đệm tay trái)", /bg-brand/.test(rightOn ?? "") && hintAfter === 0, `class=${rightOn}`);
  await page.screenshot({ path: path.join(outDir, "learn-hands.png") });

  // 5) /learn đàn tranh
  await page.getByRole("button", { name: "Đàn tranh", exact: true }).click();
  await page.waitForTimeout(300);
  const laneHints = await page.evaluate(() => [...document.querySelectorAll('[data-testid="instrument-lanes"] [data-testid="key-hint"]')].map((h) => h.textContent));
  await page.keyboard.down("KeyQ");
  await page.waitForTimeout(80);
  const firstLane = await page.evaluate(() => document.querySelector('[data-testid="instrument-lanes"] button')?.getAttribute("data-active"));
  await page.keyboard.up("KeyQ");
  check("đàn tranh: chữ phím in trên làn, Q làm sáng làn đầu", laneHints[0] === "Q" && firstLane === "true", `${laneHints.slice(0, 5).join(" ")}... active=${firstLane}`);
  await page.locator('[data-testid="instrument-lanes"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(outDir, "learn-tranh-hints.png") });

  check("không có lỗi JavaScript", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error("KEYBOARD E2E ERROR:", e);
  process.exit(1);
});

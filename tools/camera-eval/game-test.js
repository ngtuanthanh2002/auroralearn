// E2E mini game: phải đăng nhập, Mini game cạnh logo, một bài, 1 lượt, hết lượt thì không chơi được.
// Dùng: BROWSER_EXE=... node game-test.js <baseUrl> <apiUrl> [thư mục ảnh]
// Ví dụ: node game-test.js http://localhost:3000 http://localhost:8010 D:/tmp/shots
// Mỗi lượt chơi thật mất khoảng 50 giây.
const { chromium } = require("playwright");
const path = require("path");

const [baseUrl, apiUrl, shotDir] = process.argv.slice(2);
if (!baseUrl || !apiUrl) {
  console.error("Dùng: node game-test.js <baseUrl> <apiUrl> [thư mục ảnh]");
  process.exit(2);
}

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
};
const KEY = ["ArrowLeft", "ArrowDown", "ArrowUp", "ArrowRight"];
const shot = async (page, name) => {
  if (shotDir) await page.screenshot({ path: path.join(shotDir, name) });
};

// Bấm `notes` đúng lúc theo mốc t0 của chính trang; bỏ qua mũi tên có chỉ số trong `skip`.
async function playRound(page, notes, keep = () => true) {
  await page.click('[data-testid="game-start"]');
  await page.waitForFunction((no) => window.__PIANOAI_GAME__ && window.__PIANOAI_GAME__.no === no, await page.evaluate(() => (window.__PIANOAI_GAME__ ? window.__PIANOAI_GAME__.no + 1 : 1)), { timeout: 30000 });
  const t0 = await page.evaluate(() => window.__PIANOAI_GAME__.t0);
  let n = 0;
  for (let i = 0; i < notes.length; i++) {
    if (!keep(i)) continue;
    const wait = t0 + notes[i].t * 1000 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    await page.keyboard.press(KEY[notes[i].lane]);
    n++;
  }
  return { pressed: n, t0 };
}

async function waitResult(page) {
  await page.locator('[data-testid="game-result"]').getByText(/Hạng/).waitFor({ timeout: 40000 });
  return (await page.locator('[data-testid="game-result"]').textContent()).replace(/\s+/g, " ");
}
const scoreOf = (text) => Number(text.match(/bạn\s*([\d.]+)\s*tối đa/)[1].replace(/\./g, ""));

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE, args: ["--autoplay-policy=no-user-gesture-required"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on("pageerror", (e) => jsErrors.push(String(e)));

  // --- Chưa đăng nhập ---
  await page.goto(`${baseUrl}/library`);
  await page.waitForTimeout(2500);
  check("chưa đăng nhập: không có chữ Mini game trên trang", (await page.locator('a[href="/game"]').count()) === 0);
  await page.goto(`${baseUrl}/game`);
  await page.getByText("Cần đăng nhập").waitFor({ timeout: 20000 });
  check("chưa đăng nhập: /game chỉ hiện yêu cầu đăng nhập, không có khung chơi", (await page.locator("canvas").count()) === 0);
  const anon = await page.request.get(`${apiUrl}/api/game/state`);
  check("chưa đăng nhập: API chart trả 401", anon.status() === 401, String(anon.status()));
  await page.goto(`${baseUrl}/game/demo-ode-to-joy?difficulty=easy`);
  await page.waitForURL(/\/game(\?|$)/, { timeout: 20000 });
  check("đường cũ theo từng bài chuyển về /game", true);

  // --- Đăng nhập ---
  const email = `game-${Date.now()}@example.com`;
  const reg = await page.request.post(`${apiUrl}/api/auth/register`, { data: { email, password: "password123" } });
  const { accessToken: token, user } = await reg.json();
  const auth = { Authorization: `Bearer ${token}` };
  await page.evaluate(
    ([t, u]) => {
      localStorage.setItem("pianoai.token", t);
      localStorage.setItem("pianoai.user", JSON.stringify(u));
    },
    [token, user],
  );

  await page.goto(`${baseUrl}/library`);
  const link = page.locator('header a[href="/game"]');
  await link.waitFor({ timeout: 20000 });
  const pos = await page.evaluate(() => {
    const logo = document.querySelector('header a[aria-label^="Aurora"]').getBoundingClientRect();
    const a = document.querySelector('header a[href="/game"]');
    const firstNav = document.querySelector('header nav a').getBoundingClientRect();
    const span = a.querySelector(".nav-highlight");
    const cs = getComputedStyle(span);
    return { gap: a.getBoundingClientRect().left - logo.right, beforeMenu: a.getBoundingClientRect().right < firstNav.left, color: cs.color, anim: cs.animationName, inMenu: document.querySelectorAll('header nav a[href="/game"]').length };
  });
  check("Mini game nằm ngay bên phải logo, trước menu", pos.gap >= 0 && pos.gap < 40 && pos.beforeMenu && pos.inMenu === 0, JSON.stringify(pos));
  check("Mini game chữ đỏ nhấp nháy", pos.color === "rgb(255, 107, 107)" && pos.anim === "nav-glow");

  // --- Biệt danh trước khi chơi ---
  await page.goto(`${baseUrl}/game`);
  await page.locator("#nickname").waitFor({ timeout: 20000 });
  check("chưa có biệt danh: chưa có nút chơi", (await page.locator('[data-testid="game-start"]').count()) === 0);
  const nick = `E2E ${String(Date.now()).slice(-5)}`;
  await page.fill("#nickname", nick);
  await page.click('form:has(#nickname) button[type="submit"]');
  await page.locator('[data-testid="game-start"]').waitFor({ timeout: 10000 });
  check("đặt biệt danh xong có nút Bắt đầu chơi", (await page.locator('[data-testid="game-start"]').textContent()).includes("Bắt đầu chơi"));
  check("dải tiêu đề có luật chơi mới, 1 lượt", (await page.getByText("Bạn có 1 lượt chơi để chinh phục điểm số cao nhất").count()) === 1);
  check("không còn chọn bài, chọn độ khó", (await page.getByText("Chọn bài").count()) === 0 && (await page.getByText("Độ khó").count()) === 0);
  await page.waitForTimeout(300);
  await shot(page, "game-ready.png");

  const state = await (await page.request.get(`${apiUrl}/api/game/state`, { headers: auth })).json();
  const notes = state.chart.notes;
  check("chart Happy Birthday", state.chart.title === "Happy Birthday" && notes.length === 84, `${notes.length} mũi tên, tối đa ${state.chart.maxScore}`);

  // --- Lượt duy nhất: bấm đủ, chụp ảnh giữa bài ---
  const second = playRound(page, notes);
  await page.waitForFunction(() => window.__PIANOAI_GAME__ && window.__PIANOAI_GAME__.no === 1, null, { timeout: 30000 });
  const t0 = await page.evaluate(() => window.__PIANOAI_GAME__.t0);
  await new Promise((r) => setTimeout(r, Math.max(0, t0 + 8000 - Date.now())));
  await shot(page, "game-easy.png");
  await new Promise((r) => setTimeout(r, Math.max(0, t0 + 15600 - Date.now())));
  await shot(page, "game-speedup.png");
  await new Promise((r) => setTimeout(r, Math.max(0, t0 + 40000 - Date.now())));
  await shot(page, "game-fast.png");
  await second;
  const taps = await page.evaluate(() => window.__PIANOAI_GAME__.taps);
  const offsets = taps.map((tp, i) => tp.t - notes[i].t);
  console.log(`     trang ghi ${taps.length} lần bấm, lệch trung bình ${((offsets.reduce((a, b) => a + b, 0) / offsets.length) * 1000).toFixed(0)} ms, lớn nhất ${(Math.max(...offsets.map(Math.abs)) * 1000).toFixed(0)} ms`);
  const r2 = await waitResult(page);
  const s2 = scoreOf(r2);
  check("bấm đủ: có điểm, không trượt, có độ lệch trung bình", s2 > 0 && /Trượt\s*0(?!\d)/.test(r2) && /Độ lệch trung bình [\d,]+ ms/.test(r2), r2.slice(0, 180));
  await shot(page, "game-result.png");

  // --- Bảng + hết lượt ---
  const board = await page.locator('section[aria-labelledby="leaderboard-title"]').textContent();
  check("bảng xếp hạng có biệt danh, không có email", board.includes(nick) && !board.includes(email));
  const after = await (await page.request.get(`${apiUrl}/api/game/state`, { headers: auth })).json();
  const mine = after.leaderboard.rows.filter((r) => r.nickname === nick);
  check("bảng có một dòng của người chơi, kèm độ lệch", mine.length === 1 && mine[0].score === s2 && mine[0].meanErrorMs !== null && /lệch [\d,]+ ms/.test(board), JSON.stringify(mine));
  check("không còn nút chơi sau lượt duy nhất", (await page.locator('[data-testid="game-start"]').count()) === 0);
  await page.reload();
  await page.getByText("Bạn đã dùng hết lượt chơi").waitFor({ timeout: 20000 });
  check("tải lại trang: báo hết lượt, không có nút chơi", (await page.locator('[data-testid="game-start"]').count()) === 0);
  const third = await page.request.post(`${apiUrl}/api/game/attempts`, { headers: auth });
  check("API từ chối lượt 2 (403)", third.status() === 403, String(third.status()));
  await page.waitForTimeout(300);
  await shot(page, "game-exhausted.png");

  // --- Điện thoại ---
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/game`);
  await page.getByText("Bạn đã dùng hết lượt chơi").waitFor({ timeout: 20000 });
  const mob = await page.evaluate(() => {
    const logo = document.querySelector('header a[aria-label^="Aurora"]').getBoundingClientRect();
    const g = document.querySelector('header a[href="/game"]').getBoundingClientRect();
    const out = document.querySelector('header button').getBoundingClientRect();
    const menu = document.querySelector('header summary').getBoundingClientRect();
    return { logoRight: logo.right, gameLeft: g.left, gameRight: g.right, logoutLeft: out.left, menuRight: menu.right, vw: innerWidth, docW: document.documentElement.scrollWidth, canvas: document.querySelector("canvas").getBoundingClientRect().width };
  });
  check("điện thoại: Mini game vẫn cạnh logo, header không tràn", mob.gameLeft >= mob.logoRight && mob.gameRight <= mob.logoutLeft && mob.menuRight <= mob.vw && mob.docW <= mob.vw, JSON.stringify(mob));
  await shot(page, "game-mobile.png");

  // --- Cảm ứng: tài khoản mới, chạm vào làn; nút trợ lý ẩn; thoát giữa chừng mất lượt ---
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await phone.newPage();
  p.on("pageerror", (e) => jsErrors.push(String(e)));
  const reg2 = await p.request.post(`${apiUrl}/api/auth/register`, { data: { email: `game-t-${Date.now()}@example.com`, password: "password123" } });
  const u2 = await reg2.json();
  const auth2 = { Authorization: `Bearer ${u2.accessToken}` };
  await p.request.put(`${apiUrl}/api/game/nickname`, { headers: auth2, data: { nickname: `Tap ${String(Date.now()).slice(-6)}` } });
  const me2 = await (await p.request.get(`${apiUrl}/api/auth/me`, { headers: auth2 })).json();
  await p.goto(`${baseUrl}/game`);
  await p.evaluate(
    ([t, u]) => {
      localStorage.setItem("pianoai.token", t);
      localStorage.setItem("pianoai.user", JSON.stringify(u));
    },
    [u2.accessToken, me2],
  );
  await p.goto(`${baseUrl}/game`);
  await p.locator('[data-testid="game-start"]').waitFor({ timeout: 20000 });
  await p.waitForSelector("[data-chat-widget]", { timeout: 20000 });
  check("trợ lý chat hiện khi chưa chơi", await p.locator("[data-chat-widget]").first().isVisible());
  await p.tap('[data-testid="game-start"]');
  await p.waitForFunction(() => Boolean(window.__PIANOAI_GAME__), null, { timeout: 30000 });
  check("đang chơi: trợ lý chat ẩn, không đè làn phải", !(await p.locator("[data-chat-widget]").first().isVisible()));
  const t02 = await p.evaluate(() => window.__PIANOAI_GAME__.t0);
  await new Promise((r) => setTimeout(r, Math.max(0, t02 - Date.now())));
  await p.tap('[data-testid="lane-0"]');
  await p.tap('[data-testid="lane-3"]');
  const tapped = await p.evaluate(() => window.__PIANOAI_GAME__.taps.map((x) => x.lane));
  check("chạm vào làn được ghi nhận đúng làn", JSON.stringify(tapped) === "[0,3]", JSON.stringify(tapped));
  p.on("dialog", (d) => d.accept());
  await p.reload();
  await p.getByText("Bạn đã dùng hết lượt chơi").waitFor({ timeout: 20000 });
  check("tải lại giữa chừng: mất lượt, không chơi lại được", (await p.locator('[data-testid="game-start"]').count()) === 0);
  await phone.close();

  check("không có lỗi JavaScript", jsErrors.length === 0, jsErrors.join(" | ").slice(0, 300));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} OK`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

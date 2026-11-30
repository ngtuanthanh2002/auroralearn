// Đo "giật" khi bấm menu Tiến độ: ghi lại từng khung hình (vị trí dải tiêu đề, khung chờ, chân trang) + layout shift.
// Dùng: BROWSER_EXE=... node progress-jank-test.js <baseUrl> <apiUrl> [email] [matKhau]
// Không truyền email thì tự đăng ký một tài khoản thử.
const { chromium } = require("playwright");

const [baseUrl, apiUrl, emailArg, passArg] = process.argv.slice(2);

(async () => {
  const email = emailArg || `jank-${Date.now()}@example.com`;
  const password = passArg || "matkhau-thu-123";
  const path = emailArg ? "/api/auth/login" : "/api/auth/register";
  const res = await fetch(`${apiUrl}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  if (!res.ok) throw new Error(`${path} ${res.status} ${await res.text()}`);
  const auth = await res.json();

  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(([t, u]) => {
    localStorage.setItem("pianoai.token", t);
    localStorage.setItem("pianoai.user", u);
  }, [auth.accessToken, JSON.stringify(auth.user)]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${baseUrl}/library`, { waitUntil: "networkidle", timeout: 90000 });

  await page.evaluate(() => {
    window.__shifts = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (!e.hadRecentInput) window.__shifts.push({ t: Math.round(e.startTime), v: +e.value.toFixed(4) });
    }).observe({ type: "layout-shift", buffered: false });
    window.__frames = [];
    const t0 = performance.now();
    window.__t0 = t0;
    const tick = () => {
      const h1 = document.querySelector("main h1");
      const pulse = document.querySelector("main .animate-pulse");
      const foot = document.querySelector("footer");
      const s = [
        location.pathname,
        h1 ? `h1 ${Math.round(h1.getBoundingClientRect().top)} op ${getComputedStyle(h1).opacity.slice(0, 4)}` : "khong h1",
        pulse ? `cho ${Math.round(pulse.getBoundingClientRect().height)}` : "",
        foot ? `footer ${Math.round(foot.getBoundingClientRect().top)}` : "",
      ].join(" | ");
      const last = window.__frames[window.__frames.length - 1];
      if (!last || last.s !== s) window.__frames.push({ t: Math.round(performance.now() - t0), s });
      if (performance.now() - t0 < 5000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.getByRole("navigation").getByRole("link", { name: "Tiến độ" }).first().click();
  await page.waitForTimeout(5500);
  const out = await page.evaluate(() => ({ frames: window.__frames, shifts: window.__shifts }));
  for (const f of out.frames) console.log(String(f.t).padStart(5), "ms", f.s);
  const cls = out.shifts.reduce((a, s) => a + s.v, 0);
  console.log("layout shift:", out.shifts.map((s) => `${s.t}:${s.v}`).join(" "), "| tong", cls.toFixed(3));
  console.log("loi JS", errors.length, errors.slice(0, 3).join(" / "));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

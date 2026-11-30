// E2E TOÀN LUỒNG PIANO: đăng ký, tải bài MIDI, thư viện, học bài (chấm điểm qua MIDI giả), tiến độ, sửa bài.
// Mỗi bước tự bắt lỗi và ghi lại, một bước hỏng không làm dừng cả kịch bản.
// Dùng: BROWSER_EXE="C:/Program Files/Google/Chrome/Application/chrome.exe" node full-flow.js <baseUrl> <apiUrl> <file.mid>
const { chromium } = require("playwright");
const path = require("path");

const [baseUrl = "http://localhost:3000", apiUrl = "http://localhost:8010", midiPath] = process.argv.slice(2);

const FAKE_MIDI = () => {
  const listeners = { input: null };
  const input = {
    id: "fake-1",
    name: "PianoAI Fake MIDI",
    manufacturer: "test",
    state: "connected",
    set onmidimessage(fn) {
      listeners.input = fn;
    },
    get onmidimessage() {
      return listeners.input;
    },
  };
  const access = { inputs: new Map([["fake-1", input]]), outputs: new Map(), onstatechange: null, sysexEnabled: false };
  navigator.requestMIDIAccess = async () => access;
  window.__sendMidi = (status, note, velocity) => {
    if (listeners.input) listeners.input({ data: new Uint8Array([status, note, velocity]) });
    return Boolean(listeners.input);
  };
};

const results = [];
const consoleErrors = [];
const httpErrors = [];

async function step(name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, ms: Date.now() - t0, detail: detail ?? "" });
    console.log(`OK   ${name} (${Date.now() - t0} ms) ${JSON.stringify(detail ?? "")}`);
    return detail;
  } catch (e) {
    results.push({ name, ok: false, ms: Date.now() - t0, error: String(e.message || e).slice(0, 300) });
    console.log(`LOI  ${name}: ${String(e.message || e).slice(0, 300)}`);
    return null;
  }
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXE,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  await context.addInitScript(FAKE_MIDI);
  const page = await context.newPage();
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(`console: ${m.text().slice(0, 200)}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.request().method()} ${r.url().slice(0, 130)}`);
  });

  const email = `e2e${Date.now()}@test.local`;
  const password = "matkhau123";
  let songId = null;

  await step("Trang chủ hiển thị đàn piano", async () => {
    await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 90000 });
    const keys = await page.locator(".piano-key").count();
    if (keys === 0) throw new Error("không thấy phím đàn nào");
    return { soPhim: keys, tieuDe: await page.title() };
  });

  await step("Đăng ký tài khoản mới", async () => {
    // Từ 19/09 "Đăng ký" là một tab của trang đăng nhập; mở thẳng tab đó như copyright-flow.js.
    await page.goto(`${baseUrl}/login?tab=register`, { waitUntil: "networkidle", timeout: 60000 });
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').first().fill(password);
    await page.locator('button[type="submit"]').click();
    await page.waitForTimeout(3000);
    const store = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((x) => /token/i.test(x));
      return { key: key ?? null, coToken: Boolean(key && localStorage.getItem(key)) };
    });
    if (!store.coToken) throw new Error(`không lưu được token, url hiện tại ${page.url()}`);
    return { email, ...store, url: page.url() };
  });

  await step("Tải bài MIDI lên", async () => {
    await page.goto(`${baseUrl}/upload`, { waitUntil: "networkidle", timeout: 60000 });
    const scoreCard = page.locator("section", { hasText: "Nhập MIDI / MusicXML" });
    const input = scoreCard.locator('input[type="file"]');
    if ((await input.count()) === 0) throw new Error("trang tải lên không có ô chọn file");
    await input.setInputFiles(path.resolve(midiPath));
    await page.waitForTimeout(1500);
    // Cam kết quyền là bắt buộc từ 19/09 (nút Nhập bài khóa tới khi tick).
    await scoreCard.locator('[data-testid="rights-confirm"]').check();
    await scoreCard.getByRole("button", { name: "Nhập bài" }).click();
    await page.waitForTimeout(6000);
    const link = page.locator('a[href*="/learn/"], a[href*="/editor/"]').first();
    if (await link.count()) {
      const href = (await link.getAttribute("href")) || "";
      songId = (href.match(/\/(?:learn|editor)\/([^/?#]+)/) || [])[1] || null;
    }
    const text = (await page.evaluate(() => document.body.innerText)).replace(/\s*\n+\s*/g, " | ");
    return { songId, manHinh: text.slice(0, 400) };
  });

  await step("Thư viện có bài vừa tải", async () => {
    await page.goto(`${baseUrl}/library`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(2500);
    if (!songId) {
      const link = page.locator('a[href*="/learn/"]').first();
      if (await link.count()) songId = (((await link.getAttribute("href")) || "").match(/\/learn\/([^/?#]+)/) || [])[1] || null;
    }
    const text = await page.evaluate(() => document.body.innerText);
    if (!/test-song/i.test(text)) throw new Error("không thấy tên bài vừa tải trong thư viện");
    return { songId, soLienKetHocBai: await page.locator('a[href*="/learn/"]').count() };
  });

  await step("Học bài: chấm điểm bằng MIDI giả", async () => {
    if (!songId) throw new Error("chưa có mã bài để mở trang học");
    await page.goto(`${baseUrl}/learn/${songId}`, { waitUntil: "networkidle", timeout: 90000 });
    const notes = await page.evaluate(
      async ({ id, api }) => {
        const key = Object.keys(localStorage).find((x) => /token/i.test(x));
        const token = key ? localStorage.getItem(key) : null;
        const res = await fetch(`${api}/api/songs/${id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
        if (!res || !res.ok) return null;
        const song = await res.json();
        const track = song.tracks.find((t) => t.role === "melody") || song.tracks[0];
        return track ? track.notes.slice(0, 8).map((n) => n.midi) : null;
      },
      { id: songId, api: apiUrl },
    );
    const melody = notes && notes.length ? notes : [60, 62, 64, 65, 67, 69, 71, 72];
    const scoreBtn = page.getByRole("button", { name: /chấm điểm/i }).first();
    if (await scoreBtn.count()) await scoreBtn.click();
    const midiBtn = page.getByRole("button", { name: /kết nối midi/i }).first();
    if (await midiBtn.count()) await midiBtn.click();
    await page.getByRole("button", { name: /^bắt đầu$/i }).first().click();
    await page.waitForTimeout(2500);
    for (const m of melody) {
      await page.evaluate((n) => window.__sendMidi(0x90, n, 90), m);
      await page.waitForTimeout(320);
      await page.evaluate((n) => window.__sendMidi(0x80, n, 0), m);
      await page.waitForTimeout(120);
    }
    const sessionPost = page
      .waitForResponse((r) => r.url().includes("/api/sessions") && r.request().method() === "POST", { timeout: 15000 })
      .catch(() => null);
    await page.getByRole("button", { name: /kết thúc/i }).first().click();
    await page.waitForTimeout(2500);
    const res = await sessionPost;
    const text = await page.evaluate(() => {
      const t = document.body.innerText;
      const i = t.search(/nốt đúng/i);
      return i < 0 ? t.slice(0, 200) : t.slice(Math.max(0, i - 60), i + 220);
    });
    return { soNotGui: melody.length, luuPhien: res ? res.status() : "khong goi POST /api/sessions", ketQua: text.replace(/\s*\n+\s*/g, " | ") };
  });

  await step("Bài mẫu ở chế độ chờ vẫn lưu tiến độ", async () => {
    await page.goto(`${baseUrl}/learn/demo-ode-to-joy`, { waitUntil: "networkidle", timeout: 90000 });
    const midiBtn = page.getByRole("button", { name: /kết nối midi/i }).first();
    if (await midiBtn.count()) await midiBtn.click();
    await page.getByRole("button", { name: /^bắt đầu$/i }).first().click();
    await page.waitForTimeout(2500);
    for (const m of [64, 64, 65, 67]) {
      await page.evaluate((n) => window.__sendMidi(0x90, n, 90), m);
      await page.waitForTimeout(260);
      await page.evaluate((n) => window.__sendMidi(0x80, n, 0), m);
      await page.waitForTimeout(120);
    }
    const sessionPost = page
      .waitForResponse((r) => r.url().includes("/api/sessions") && r.request().method() === "POST", { timeout: 15000 })
      .catch(() => null);
    await page.getByRole("button", { name: /kết thúc/i }).first().click();
    await page.waitForTimeout(2000);
    const res = await sessionPost;
    if (!res) throw new Error("chế độ chờ không gửi buổi tập lên server");
    return { luuPhien: res.status() };
  });

  await step("Trang tiến độ", async () => {
    await page.goto(`${baseUrl}/progress`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(3000);
    const text = (await page.evaluate(() => document.body.innerText)).replace(/\s*\n+\s*/g, " | ");
    return { manHinh: text.slice(0, 350) };
  });

  await step("Đổi mật khẩu", async () => {
    await page.goto(`${baseUrl}/progress`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /đổi mật khẩu/i }).first().click();
    const boxes = page.locator('input[type="password"]');
    // Gõ SAI mật khẩu hiện tại: phải báo lỗi mà KHÔNG đăng xuất (trước 2026-09-21 server trả 401 và web đá ra trang đăng nhập).
    await boxes.nth(0).fill("sai-mat-khau-cu");
    await boxes.nth(1).fill("matkhaumoi456");
    await boxes.nth(2).fill("matkhaumoi456");
    const wrong = page
      .waitForResponse((r) => r.url().includes("/api/auth/change-password"), { timeout: 15000 })
      .catch(() => null);
    await page.getByRole("button", { name: /^đổi mật khẩu$/i }).last().click();
    const wr = await wrong;
    await page.waitForTimeout(1500);
    if (!page.url().includes("/progress")) throw new Error(`gõ sai mật khẩu cũ bị đưa sang ${page.url()}`);
    const tokenLeft = await page.evaluate(() => Object.keys(localStorage).some((k) => /token/i.test(k) && localStorage.getItem(k)));
    if (!tokenLeft) throw new Error("gõ sai mật khẩu cũ làm mất phiên đăng nhập");
    await boxes.nth(0).fill(password);
    await boxes.nth(1).fill("matkhaumoi456");
    await boxes.nth(2).fill("matkhaumoi456");
    const res = page
      .waitForResponse((r) => r.url().includes("/api/auth/change-password"), { timeout: 15000 })
      .catch(() => null);
    await page.getByRole("button", { name: /^đổi mật khẩu$/i }).last().click();
    const r = await res;
    await page.waitForTimeout(1500);
    const text = await page.evaluate(() => document.body.innerText);
    if (!/Đã đổi mật khẩu/i.test(text)) throw new Error("không thấy thông báo đổi mật khẩu thành công");
    // Token mới phải dùng được ngay (trang tiến độ vẫn tải được dữ liệu)
    await page.goto(`${baseUrl}/progress`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(1500);
    const stillIn = await page.evaluate(() => document.body.innerText.includes("Tiến độ của bạn") && !document.body.innerText.includes("Đăng nhập để hệ thống"));
    if (!stillIn) throw new Error("sau khi đổi mật khẩu bị đăng xuất");
    return { sai: wr ? wr.status() : "khong goi API", doiMatKhau: r ? r.status() : "khong goi API" };
  });

  await step("Sửa bài: tạo lại bản phối rồi lưu", async () => {
    if (!songId) throw new Error("chưa có mã bài");
    await page.goto(`${baseUrl}/editor/${songId}`, { waitUntil: "networkidle", timeout: 90000 });
    await page.waitForTimeout(2000);
    const rearrange = page.getByRole("button", { name: /tạo lại bản phối/i }).first();
    if (!(await rearrange.count())) throw new Error("không thấy nút Tạo lại bản phối");
    await rearrange.click();
    await page.waitForTimeout(6000);
    const putRes = page
      .waitForResponse((r) => r.url().includes("/api/songs/") && r.request().method() === "PUT", { timeout: 20000 })
      .catch(() => null);
    const save = page.getByRole("button", { name: /^lưu/i }).first();
    if (await save.count()) await save.click();
    const res = await putRes;
    const text = (await page.evaluate(() => document.body.innerText)).replace(/\s*\n+\s*/g, " | ");
    return { luuBai: res ? res.status() : "khong goi PUT", manHinh: text.slice(0, 250) };
  });

  await step("Xóa bài vừa tải", async () => {
    await page.goto(`${baseUrl}/library`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(2000);
    page.once("dialog", (d) => d.accept());
    const del = page.getByRole("button", { name: /^Xóa bài/i }).first();
    if (!(await del.count())) throw new Error("không thấy nút xóa bài nào (bài của mình phải có)");
    const before = await page.locator("article").count();
    const delRes = page
      .waitForResponse((r) => r.url().includes("/api/songs/") && r.request().method() === "DELETE", { timeout: 15000 })
      .catch(() => null);
    await del.click();
    const res = await delRes;
    await page.waitForTimeout(1200);
    const after = await page.locator("article").count();
    if (after >= before) throw new Error(`số thẻ bài không giảm (${before} -> ${after})`);
    return { xoa: res ? res.status() : "khong goi DELETE", truoc: before, sau: after };
  });

  const shot = process.env.SHOT || ".e2e-shots/full-flow.png";
  require("fs").mkdirSync(require("path").dirname(shot), { recursive: true });
  await page.screenshot({ path: shot, fullPage: true });
  console.log("\n==== TONG KET ====");
  console.log(JSON.stringify({ results, consoleErrors: [...new Set(consoleErrors)].slice(0, 20), httpErrors: [...new Set(httpErrors)].slice(0, 20) }, null, 1));
  await browser.close();
  process.exit(results.some((r) => !r.ok) ? 1 : 0);
})().catch((e) => {
  console.error("E2E ERROR:", e);
  process.exit(1);
});

// Đo độ thẳng hàng (user 2026-11-23: "element giữa các card luôn phải thẳng hàng", "ngay hàng thẳng lối").
// Mỗi kiểm tra lấy toạ độ đỉnh (top) của các phần tử CÙNG LOẠI ở các thẻ / cột khác nhau và yêu cầu lệch nhau <= 1 px.
//   1) Footer: dòng thứ i của mọi cột (Luyện tập, Tài khoản, Liên hệ) cùng đỉnh.
//   2) /trung-tam: 4 thẻ bước: tiêu đề, nội dung cùng đỉnh; 2 thẻ lối vào: tiêu đề, mô tả, liên kết cùng đỉnh.
//   3) /trung-tam: gói Education có thẻ giá và danh sách giới hạn.
//   4) /pricing: 4 thẻ gói: dòng quyền lợi thứ i, dòng giới hạn thứ i, nút cùng đỉnh.
// Chạy ở 1440 px và 1920 px. Dùng: BROWSER_EXE=... node align-test.js <baseUrl> [thư mục ảnh]
const { chromium } = require("playwright");
const path = require("path");
const [baseUrl = "http://localhost:3000", outDir] = process.argv.slice(2);

let pass = 0;
let total = 0;
const check = (name, ok, detail = "") => {
  total++;
  if (ok) pass++;
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? " | " + detail : ""}`);
};
const spread = (arr) => (arr.length ? Math.max(...arr) - Math.min(...arr) : 0);

/** Cuộn hết trang để mọi khối có hiệu ứng hiện dần đã hiện, rồi chờ hiệu ứng xong. */
async function settle(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(2200);
}

async function run(browser, width) {
  const page = await (await browser.newContext({ viewport: { width, height: 1000 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1) Footer
  await page.goto(`${baseUrl}/trung-tam`, { waitUntil: "networkidle", timeout: 120000 });
  await settle(page);
  const rows = await page.evaluate(() => {
    const cols = [...document.querySelectorAll("footer nav ul, footer h2 + ul")].filter((u) => !u.closest('nav[aria-label="Pháp lý"]'));
    return cols.map((u) => [...u.children].map((li) => Math.round(li.getBoundingClientRect().top + window.scrollY)));
  });
  const n = Math.min(...rows.map((r) => r.length));
  const worst = Math.max(...Array.from({ length: n }, (_, i) => spread(rows.map((r) => r[i]))));
  check(`${width}px footer: dòng thứ 1..${n} của ${rows.length} cột cùng đỉnh`, worst <= 1, `lệch tối đa ${worst}px, cột: ${JSON.stringify(rows)}`);
  const social = await page.evaluate(() => {
    const s = [...document.querySelectorAll("footer h2 + ul li")].find((li) => li.querySelector('a[target="_blank"]'));
    const navLists = [...document.querySelectorAll("footer nav ul")];
    const fourth = navLists[0]?.children[3];
    return s && fourth ? [Math.round(s.getBoundingClientRect().top), Math.round(fourth.getBoundingClientRect().top)] : null;
  });
  check(`${width}px footer: nút Facebook cùng hàng với dòng thứ 4 bên cạnh`, social && Math.abs(social[0] - social[1]) <= 1, JSON.stringify(social));
  // Cột thương hiệu: đáy logo ngang đáy các tiêu đề cột, đoạn giới thiệu bắt đầu ngang dòng liên kết đầu tiên;
  // chữ của mọi dòng cột Liên hệ (kể cả Facebook) bắt đầu cùng một cột dọc.
  const brand = await page.evaluate(() => {
    const top = (el) => Math.round(el.getBoundingClientRect().top);
    const bottom = (el) => Math.round(el.getBoundingClientRect().bottom);
    const logo = document.querySelector("footer svg");
    const about = [...document.querySelectorAll("footer p")][0];
    const headings = [...document.querySelectorAll("footer h2")].map(bottom);
    const firstRows = [...document.querySelectorAll("footer nav ul, footer h2 + ul")]
      .filter((u) => !u.closest('nav[aria-label="Pháp lý"]'))
      .map((u) => top(u.children[0]));
    const contactList = [...document.querySelectorAll("footer h2")].find((h) => h.textContent.trim() === "Liên hệ")?.nextElementSibling;
    const contact = contactList ? [...contactList.querySelectorAll("li a, li")].filter((el) => el.tagName === "A" || !el.querySelector("a")) : [];
    const textLeft = contact.map((el) => {
      const r = document.createRange();
      const t = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
      if (!t) return null;
      r.selectNodeContents(t);
      return Math.round(r.getBoundingClientRect().left);
    }).filter((x) => x !== null);
    return { logoBottom: bottom(logo), headings, aboutTop: top(about), firstRows, textLeft };
  });
  check(`${width}px footer: đáy logo ngang đáy tiêu đề cột`, spread([brand.logoBottom, ...brand.headings]) <= 2, JSON.stringify([brand.logoBottom, brand.headings]));
  check(`${width}px footer: đoạn giới thiệu bắt đầu ngang dòng đầu các cột`, spread([brand.aboutTop, ...brand.firstRows]) <= 2, JSON.stringify([brand.aboutTop, brand.firstRows]));
  check(`${width}px footer: chữ cột Liên hệ (gồm Facebook) thẳng cột`, brand.textLeft.length >= 4 && spread(brand.textLeft) <= 1, JSON.stringify(brand.textLeft));

  // 2) /trung-tam
  const byRow = (sel, attr) =>
    page.evaluate(
      ([s, a]) => {
        const out = {};
        for (const el of document.querySelectorAll(`${s} [data-row]`)) {
          const k = el.getAttribute(a);
          (out[k] ??= []).push(Math.round(el.getBoundingClientRect().top + window.scrollY));
        }
        return out;
      },
      [sel, attr],
    );
  const steps = await byRow('[data-testid="steps"]', "data-row");
  for (const k of ["title", "body"]) check(`${width}px trung tâm, 4 bước: ${k} cùng đỉnh`, spread(steps[k] ?? []) <= 1 && (steps[k] ?? []).length === 4, JSON.stringify(steps[k]));
  const entries = await byRow('[data-testid="entries"]', "data-row");
  for (const k of ["title", "body", "cta"]) check(`${width}px trung tâm, lối vào: ${k} cùng đỉnh`, spread(entries[k] ?? []) <= 1 && (entries[k] ?? []).length === 2, JSON.stringify(entries[k]));
  check(`${width}px trung tâm: gói Education có giá và giới hạn`, (await page.locator('[data-testid="education-limits"] li').count()) >= 3 && (await page.locator('[data-testid="education-plan"]').innerText()).includes("1.390.000"));
  if (outDir) await page.screenshot({ path: path.join(outDir, `trung-tam-${width}.png`), fullPage: true });

  // 4) /pricing
  await page.goto(`${baseUrl}/pricing`, { waitUntil: "networkidle", timeout: 120000 });
  await settle(page);
  const cards = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="plan-card"]')].map((c) => {
      const out = {};
      for (const el of c.querySelectorAll("[data-row]")) out[el.getAttribute("data-row")] = Math.round(el.getBoundingClientRect().top);
      const btn = c.lastElementChild;
      out.action = Math.round(btn.getBoundingClientRect().top);
      return out;
    }),
  );
  check(`${width}px bảng giá: 4 thẻ gói`, cards.length === 4, String(cards.length));
  const keys = [...new Set(cards.flatMap((c) => Object.keys(c)))];
  for (const k of keys) {
    const tops = cards.map((c) => c[k]).filter((v) => v !== undefined);
    if (tops.length < 2) continue;
    check(`${width}px bảng giá: ${k} cùng đỉnh ở ${tops.length} thẻ`, spread(tops) <= 1, JSON.stringify(tops));
  }
  check(`${width}px bảng giá: khối Pay-per-song mới có thẻ giá và giới hạn`, (await page.locator('[data-testid="song-pack-limits"] li').count()) >= 2 && (await page.locator('[data-testid="song-pack-plan"]').innerText()).includes("29.000"));
  if (outDir) await page.screenshot({ path: path.join(outDir, `pricing-${width}.png`), fullPage: true });
  check(`${width}px không lỗi JavaScript`, errors.length === 0, errors.join(" | "));
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  for (const w of [1440, 1920]) await run(browser, w);
  console.log(`\n${pass}/${total} OK`);
  await browser.close();
  process.exit(pass === total ? 0 : 1);
})();

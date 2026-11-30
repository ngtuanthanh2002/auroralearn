// E2E đường MIDI không cần đàn thật: thay navigator.requestMIDIAccess bằng một thiết bị giả rồi gửi nốt.
// Kiểm tra: /play sáng phím khi nhận nốt MIDI; /learn nhận nốt MIDI vào chấm điểm (hộp kết quả có nốt được tính).
// Dùng: BROWSER_EXE=... node midi-test.js <baseUrl>
const { chromium } = require("playwright");

const [baseUrl] = process.argv.slice(2);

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

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE, args: ["--autoplay-policy=no-user-gesture-required"] });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  await context.addInitScript(FAKE_MIDI);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1) /play: nốt MIDI C4 làm phím C4 sáng
  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle", timeout: 90000 });
  await page.getByRole("button", { name: "Kết nối MIDI" }).click();
  const label = await page.getByRole("button", { name: /MIDI \(\d+ thiết bị\)/ }).innerText();
  const sent = await page.evaluate(() => window.__sendMidi(0x90, 60, 100));
  await page.waitForTimeout(300);
  const activeC4 = await page.evaluate(() =>
    [...document.querySelectorAll('.piano-key[data-active="true"]')].map((k) => k.getAttribute("aria-label") || k.textContent).join("|"),
  );
  await page.evaluate(() => window.__sendMidi(0x80, 60, 0));
  console.log(JSON.stringify({ page: "/play", buttonLabel: label, handlerBound: sent, activeKeys: activeC4 }));

  // 2) /learn: chế độ chấm điểm, gửi nốt trong 6 s, kết thúc → hộp kết quả
  await page.goto(`${baseUrl}/learn/demo-ode-to-joy`, { waitUntil: "networkidle", timeout: 90000 });
  await page.getByRole("button", { name: "Chấm điểm" }).click();
  await page.getByRole("button", { name: "Kết nối MIDI" }).click();
  // Từ 20.09.26 có hai nút Bắt đầu: trên thanh công cụ và ngay giữa vùng nốt rơi (khách không thấy nút khi đã cuộn xuống).
  await page.getByRole("button", { name: "Bắt đầu" }).first().click();
  await page.waitForTimeout(2500); // đếm nhịp vào
  const melody = [64, 64, 65, 67, 67, 65, 64, 62];
  for (const m of melody) {
    await page.evaluate((n) => window.__sendMidi(0x90, n, 90), m);
    await page.waitForTimeout(350);
    await page.evaluate((n) => window.__sendMidi(0x80, n, 0), m);
    await page.waitForTimeout(150);
  }
  await page.getByRole("button", { name: "Kết thúc" }).click();
  // Kết thúc → finish() → ResultsDialog; đọc đoạn chữ của hộp kết quả trong trang.
  await page.getByText(/nốt thừa/i).first().waitFor({ timeout: 10000 });
  const resultText = await page.evaluate(() => {
    const text = document.body.innerText;
    const i = text.search(/nốt đúng/i);
    return i < 0 ? "" : text.slice(Math.max(0, i - 40), i + 260);
  });
  console.log(JSON.stringify({ page: "/learn", sentNotes: melody.length, resultText: resultText.replace(/\n+/g, " | "), errors }));
  await browser.close();
})().catch((e) => {
  console.error("MIDI E2E ERROR:", e);
  process.exit(1);
});

// E2E: chế độ "Trên không" khi GIƠ TAY LÊN (khách báo 2026-09-19: vừa giơ tay lên, chưa nhấn đã có tiếng).
// Video camera giả: MỘT khung hình tay thật (video Diabelli op.149, Wikimedia CC BY 3.0, 960x720) dịch theo trục dọc trên
// nền 960x540 rồi thu về 640x360, chu kỳ 14 s (ảnh chụp màn hình của khách KHÔNG dùng được: MediaPipe không nhận ra tay vì
// ảnh đã vẽ đè khung xương và độ phân giải thấp):
//   0-1 s tay ngoài hình | 1-3 s trượt từ dưới lên | 3-6 s đứng yên (đầu ngón nằm trong khung vàng) |
//   6-7 s nhấc lên (đầu ngón trên vạch) | 7-8 s giữ | 8-9 s hạ xuống qua vạch | 9-11 s giữ | 11-13 s rút xuống.
// Lệnh dựng video (y là độ lệch dọc theo thời gian t):
//   ffmpeg -f lavfi -i "color=c=0x303030:s=960x540:r=30:d=14" -loop 1 -i frame.jpg -filter_complex
//     "[0][1]overlay=x=0:y='if(lt(t,1),540,if(lt(t,3),540-260*(t-1),if(lt(t,6),20,if(lt(t,7),20-220*(t-6),if(lt(t,8),-200,
//     if(lt(t,9),-200+220*(t-8),if(lt(t,11),20,if(lt(t,13),20+260*(t-11),540))))))))':shortest=1,scale=640:360,format=yuv420p"
//     -t 14 raise.y4m
// Cách chấm KHÔNG dựa vào thời gian trong file (thời gian camera giả lệch với file, và MediaPipe không phải khung nào cũng thấy
// tay): mỗi lần nhấn được xếp loại theo quỹ đạo đầu ngón đo được, tính từ lúc tay xuất hiện liên tục gần nhất:
//   - HỢP LỆ: trước đó đã có khung mà đầu ngón của tay đó ở TRÊN vạch (py < 0), rồi mới đi xuống;
//   - SAI (lỗi khách báo): tay xuất hiện / đi lên mà chưa từng có đầu ngón nào ở trên vạch đã phát nốt.
// Dùng: BROWSER_EXE=... node raise-hand-test.js <baseUrl> <video.y4m> [giây] [ảnh.png]
const { chromium } = require("playwright");
const path = require("path");

const [baseUrl, video, seconds = "30", shot] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXE,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${path.resolve(video)}`,
      "--enable-unsafe-swiftshader",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1100 }, permissions: ["camera"] });
  await context.addInitScript(() => {
    window.__PIANOAI_HAND_RECORD__ = [];
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle", timeout: 120000 });
  await page.getByRole("button", { name: "Camera nhận ngón tay" }).click();
  await page.getByRole("button", { name: "Bật camera" }).click();
  await page.waitForFunction(() => window.__PIANOAI_HAND_RECORD__.length > 0, null, { timeout: 120000 });

  // Lấy mẫu trong trang mỗi 40 ms: phím đang sáng, số phím đánh dấu, gợi ý "nhấc lên".
  await page.evaluate(() => {
    window.__SAMPLES__ = [];
    setInterval(() => {
      window.__SAMPLES__.push({
        ts: performance.now() / 1000,
        active: [...document.querySelectorAll('.piano-key[data-active="true"]')].map((k) => Number(k.dataset.midi)),
        hover: document.querySelectorAll('.piano-key[data-hover="true"]').length,
        blockedHint: Boolean(document.querySelector('[data-testid="camera-blocked-hint"]')),
      });
    }, 40);
  });
  await page.waitForTimeout(Number(seconds) * 1000);
  if (shot) await page.screenshot({ path: shot, fullPage: true });
  const samples = await page.evaluate(() => window.__SAMPLES__);
  // Quỹ đạo đầu ngón (py: toạ độ dọc trong khung vàng, âm = trên vạch) từ bản ghi của useHandTracking.
  const rec = await page.evaluate(() => window.__PIANOAI_HAND_RECORD__.map((r) => ({ t: r.t, tips: r.tips.map((x) => x.py) })));
  if (process.env.DUMP) require("fs").writeFileSync(process.env.DUMP, JSON.stringify({ samples, rec }));
  await browser.close();

  // Sự kiện nhấn = phím mới xuất hiện trong danh sách phím sáng.
  const presses = [];
  let prev = new Set();
  for (const s of samples) {
    const cur = new Set(s.active);
    for (const m of cur) if (!prev.has(m)) presses.push({ ts: s.ts, midi: m });
    prev = cur;
  }
  // Xếp loại: tìm lúc tay xuất hiện liên tục gần nhất trước lần nhấn (khoảng trống không thấy tay > 0.3 s là mất tay),
  // rồi xem trong khoảng đó đã có đầu ngón nào ở trên vạch chưa.
  const classify = (p) => {
    const before = rec.filter((r) => r.t <= p.ts);
    let i = before.length - 1;
    while (i >= 0 && before[i].tips.length === 0) i--;
    let aboveSeen = false;
    let since = null;
    for (let j = i; j >= 0; j--) {
      if (before[j].tips.length === 0) break;
      if (j < i && before[j + 1].t - before[j].t > 0.3) break;
      since = before[j].t;
      if (before[j].tips.some((py) => py < 0)) aboveSeen = true;
    }
    return { ...p, ok: aboveSeen, sinceAppear: since === null ? null : +(p.ts - since).toFixed(2) };
  };
  const graded = presses.map(classify);
  const bad = graded.filter((g) => !g.ok);
  const good = graded.filter((g) => g.ok);
  const handFrames = rec.filter((r) => r.tips.length > 0).length;
  console.log(`frames=${rec.length} framesWithHand=${handFrames} pageErrors=${errors.length} ${errors.slice(0, 3).join(" | ")}`);
  console.log(`presses total=${presses.length}`);
  console.log(`  SAI - nhan khi chua tung co dau ngon tren vach (phai = 0): ${bad.length} ${JSON.stringify(bad.map((b) => [b.midi, b.sinceAppear]))}`);
  console.log(`  hop le - da o tren vach roi moi di xuong: ${good.length} ${JSON.stringify(good.map((b) => [b.midi, b.sinceAppear]))}`);
  console.log(`  mau co goi y "nhac len": ${samples.filter((s) => s.blockedHint).length}/${samples.length}`);
  console.log(`  so phim danh dau (hover) nhieu nhat cung luc: ${Math.max(0, ...samples.map((s) => s.hover))}`);
})().catch((e) => {
  console.error("RAISE E2E ERROR:", e);
  process.exit(1);
});

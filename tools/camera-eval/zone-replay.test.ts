// Chạy lại bộ nhấn "Trên không" (ZonePressDetector) trên landmark THẬT đã ghi sẵn, không cần trình duyệt, kết quả tất
// định (camera giả phát lặp nên mỗi lần chạy trên trình duyệt lấy một quãng video khác nhau, khó so hai cấu hình).
//
// Dữ liệu: D:/tmp/pianovam/rec2_{anthem,haydn,home}.json - landmark MediaPipe ghi từ 3 bản PianoVAM (camera nhìn từ trên
// xuống đàn thật, CC BY-NC-SA 4.0, chỉ dùng nội bộ để đo). Không có file thì bỏ qua.
// Tái hiện đúng đường xử lý của useHandTracking cho chế độ Trên không: bộ lọc PRESS_ONE_EURO theo từng tay, khung vàng
// mặc định (DEFAULT_AIR_CORNERS, video lật gương), bàn phím 3 quãng tám C3..C6 của trang /play.
//
// Chạy (từ thư mục web): npx vitest run --dir ../tools/camera-eval zone-replay
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "vitest";
import { mapFingertips, type TrackedHand } from "../../web/src/lib/hand/fingerKeyMapper";
import { computeHomography, type Point2 } from "../../web/src/lib/hand/homography";
import { LandmarkSetFilter, PRESS_ONE_EURO } from "../../web/src/lib/hand/oneEuroFilter";
import { DEFAULT_ZONE_PRESS, ZonePressDetector, type ZonePressParams } from "../../web/src/lib/hand/zonePress";
import { buildKeyboardLayout } from "../../web/src/lib/music/notes";
import type { Hand } from "../../web/src/lib/song/types";

const DATA = "D:/tmp/pianovam";
const NAMES = ["anthem", "haydn", "home"];
// Khung của các lần đo trước 2026-11-22 (DEFAULT_AIR_CORNERS cũ). Mặc định mới (lib/hand/airFrame.ts) thấp hơn, nhưng
// bản ghi PianoVAM nhìn từ trên xuống nên giữ khung cũ để số đo so sánh được với các lần trước.
const AIR_CORNERS: Point2[] = [
  { x: 0.08, y: 0.5 },
  { x: 0.92, y: 0.5 },
  { x: 0.92, y: 0.85 },
  { x: 0.08, y: 0.85 },
];

interface Frame {
  t: number;
  raw: { label: Hand; lm: [number, number, number][] }[];
}

function replay(frames: Frame[], params: ZonePressParams) {
  const layout = buildKeyboardLayout(48, 84);
  const H = computeHomography(
    AIR_CORNERS.map((p) => ({ x: 1 - p.x, y: p.y })),
    [
      { x: 0, y: 0 },
      { x: layout.whiteKeyCount, y: 0 },
      { x: layout.whiteKeyCount, y: 1 },
      { x: 0, y: 1 },
    ],
  );
  const zone = new ZonePressDetector(params);
  const filters = new Map<Hand, LandmarkSetFilter>();
  let presses = 0;
  let blockedFrames = 0;
  for (const f of frames) {
    const seen = new Set<Hand>();
    const hands: TrackedHand[] = [];
    for (const r of f.raw) {
      if (seen.has(r.label)) continue;
      seen.add(r.label);
      let flt = filters.get(r.label);
      if (!flt) filters.set(r.label, (flt = new LandmarkSetFilter(21, PRESS_ONE_EURO)));
      hands.push({ hand: r.label, score: 1, landmarks: flt.filter(r.lm.map(([x, y, z]) => ({ x, y, z })), f.t) });
    }
    for (const h of filters.keys()) if (!seen.has(h)) filters.get(h)!.reset();
    const events = zone.update(mapFingertips(hands, H, layout), layout, { time: f.t });
    presses += events.filter((e) => e.type === "press").length;
    for (const st of zone.fingerStates().values()) if (st.phase === "blocked") blockedFrames++;
  }
  return { presses, blockedFrames };
}

test.skipIf(!existsSync(`${DATA}/rec2_anthem.json`))("so số lần nhấn: có / không có luật ngón dính theo", () => {
  const rows = NAMES.map((name) => {
    const rec = JSON.parse(readFileSync(`${DATA}/rec2_${name}.json`, "utf8")) as { frames: Frame[] };
    const without = replay(rec.frames, { ...DEFAULT_ZONE_PRESS, leadGap: Infinity });
    const withRule = replay(rec.frames, DEFAULT_ZONE_PRESS);
    return { name, frames: rec.frames.length, without: without.presses, with: withRule.presses };
  });
  writeFileSync("D:/tmp/pianovam/zone-replay.json", JSON.stringify(rows, null, 1));
});

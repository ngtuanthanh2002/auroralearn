// Đo độ chính xác nhận KỸ THUẬT (rung, nhấn lên, nhấn xuống) qua micro, trên Guzheng_Tech99 (CC BY-NC-ND 4.0, chỉ dùng
// nội bộ để đo). Chạy ĐÚNG mã sản phẩm: pitchy (cùng phiên bản trong web/node_modules) + web/src/lib/input/technique.ts
// (Node 24 tự bỏ kiểu TypeScript), cắt khung giống micPitch.ts: cửa sổ 2048 mẫu, 60 khung/giây (nhịp requestAnimationFrame),
// minClarity 0.9, minVolumeDecibels -30 (mặc định sản phẩm đã đo 2026-09-17).
//
// Phân đoạn nốt lấy theo NHÃN (onset/offset) để đo riêng khả năng xếp loại kỹ thuật; chỉ dùng nốt đơn âm.
// Chọn ngưỡng trên --tune (train + validation), báo trên --test (chưa dùng để chọn). In kèm mốc: "luôn đoán gảy thường"
// và "xáo nhãn" (giữ tỉ lệ lớp) để biết con số có ý nghĩa.
//
// Dùng (chạy trong thư mục web để Node tìm thấy pitchy):
//   node ../tools/mic-eval/technique_eval.mjs --tune D:/tmp/guzheng/train,D:/tmp/guzheng/val --test D:/tmp/guzheng/full --out D:/tmp/guzheng/tech.json
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []),
);
const webDir = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../../web");
const { PitchDetector } = await import(pathToFileURL(path.join(webDir, "node_modules/pitchy/index.js")).href);
const tech = await import(pathToFileURL(path.join(webDir, "src/lib/input/technique.ts")).href);

// Nhãn IPT của Guzheng_Tech99 (dataset_info.json): 0 chanyin, 1 boxian, 2 shanghua, 3 xiahua, 4 huazhi/guazou/lianmo/liantuo,
// 5 yaozhi, 6 dianyin. Ánh xạ sang kỹ thuật của app; các lớp khác không có trong app thì tính là "khac" (âm tính).
const IPT = { 0: "rung", 1: "thuong", 2: "nhan-len", 3: "nhan-xuong" };
const TARGETS = ["rung", "nhan-len", "nhan-xuong"];

function readWav(file) {
  const b = fs.readFileSync(file);
  let p = 12;
  let fmt = null;
  let data = null;
  while (p < b.length) {
    const id = b.toString("ascii", p, p + 4);
    const size = b.readUInt32LE(p + 4);
    if (id === "fmt ") fmt = { channels: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === "data") data = b.subarray(p + 8, p + 8 + size);
    p += 8 + size + (size % 2);
  }
  if (!fmt || !data || fmt.bits !== 16) throw new Error(`WAV không hỗ trợ: ${file}`);
  const n = data.length / 2 / fmt.channels;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = data.readInt16LE(i * 2 * fmt.channels) / 32768;
  return { sr: fmt.sr, samples: out };
}

/** Mọi khung (kể cả không có cao độ) kèm âm lượng dB, giống micPitch.ts. */
function audioTrack(samples, sr) {
  const size = 2048;
  const hop = sr / 60;
  const det = PitchDetector.forFloat32Array(size);
  det.minVolumeDecibels = -30;
  const out = [];
  for (let end = size; end <= samples.length; end += hop) {
    const e = Math.round(end);
    const buf = samples.subarray(e - size, e);
    const [freq, clarity] = det.findPitch(buf, sr);
    out.push({ t: e / sr, midi: clarity >= 0.9 && freq > 0 ? 69 + 12 * Math.log2(freq / 440) : null, db: tech.rmsDb(buf) });
  }
  return out;
}

const pitchTrack = (samples, sr) => audioTrack(samples, sr).filter((f) => f.midi !== null).map((f) => ({ t: f.t, midi: f.midi }));
const cache = new Map();

function loadSplit(dirs) {
  const notes = [];
  for (const dir of dirs.split(",")) {
    const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
    for (const rec of index) {
      const lab = JSON.parse(fs.readFileSync(path.join(dir, `${rec.name}.json`), "utf8"));
      const { sr, samples } = readWav(path.join(dir, rec.wav));
      const audio = audioTrack(samples, sr);
      cache.set(`${dir}/${rec.name}`, { audio, notes: lab.notes });
      const frames = audio.filter((f) => f.midi !== null).map((f) => ({ t: f.t, midi: f.midi }));
      let i = 0;
      for (const n of lab.notes) {
        if (!n.mono) continue;
        while (i < frames.length && frames[i].t < n.onset) i++;
        const seg = [];
        for (let j = i; j < frames.length && frames[j].t <= n.offset; j++) seg.push(frames[j]);
        notes.push({ rec: `${path.basename(dir)}/${rec.name}`, label: IPT[n.ipt] ?? "khac", feats: tech.techniqueFeatures(seg) });
      }
      process.stderr.write(`${dir}/${rec.name}: ${lab.notes.length} nốt\n`);
    }
  }
  return notes;
}

function score(notes, predict) {
  const out = {};
  for (const c of TARGETS) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const n of notes) {
      const p = predict(n);
      if (p === c && n.label === c) tp++;
      else if (p === c) fp++;
      else if (n.label === c) fn++;
    }
    const P = tp + fp ? tp / (tp + fp) : 0;
    const R = tp + fn ? tp / (tp + fn) : 0;
    out[c] = { support: tp + fn, predicted: tp + fp, P: +P.toFixed(3), R: +R.toFixed(3), F: +(P + R ? (2 * P * R) / (P + R) : 0).toFixed(3) };
  }
  return out;
}

const macro = (s, classes) => classes.reduce((a, c) => a + s[c].F, 0) / classes.length;

const tune = loadSplit(args.tune);
// --dump-tune: xuất đặc trưng tập tune để phân tích (KHÔNG xuất tập test, tránh chọn cách làm theo tập test).
if (args["dump-tune"]) fs.writeFileSync(args["dump-tune"], JSON.stringify(tune));
const test = loadSplit(args.test);
const present = TARGETS.filter((c) => tune.some((n) => n.label === c));

// Lưới tham số
const grid = [];
// Lưới đã mở rộng sau lần chạy đầu vì giá trị chọn nằm ở mép lưới cũ.
for (const minBend of [0.4, 0.5, 0.6, 0.7, 0.8, 1.0])
  for (const vibratoMinExtent of [0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12])
    for (const vibratoMinCycles of [1, 1.5, 2, 3])
      for (const vibratoMinHz of [0, 1, 2, 3])
        for (const vibratoMaxHz of [10, 14, 20, 30])
          for (const minDuration of [0.05, 0.1, 0.15, 0.25])
            grid.push({ minBend, vibratoMinExtent, vibratoMinCycles, vibratoMinHz, vibratoMaxHz, minDuration });

let best = null;
for (const p of grid) {
  const s = score(tune, (n) => tech.classifyTechnique(n.feats, p));
  const m = macro(s, present);
  if (!best || m > best.m) best = { p, m, s };
}

const rng = (() => {
  let x = 12345;
  return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
})();
const shuffled = test.map((n) => n.label).sort(() => rng() - 0.5);

const result = {
  counts: {
    tune: Object.fromEntries([...TARGETS, "thuong", "khac"].map((c) => [c, tune.filter((n) => n.label === c).length])),
    test: Object.fromEntries([...TARGETS, "thuong", "khac"].map((c) => [c, test.filter((n) => n.label === c).length])),
  },
  chosen: best.p,
  tuneScore: best.s,
  testChosen: score(test, (n) => tech.classifyTechnique(n.feats, best.p)),
  testDefault: score(test, (n) => tech.classifyTechnique(n.feats)),
  baselineAlwaysPlain: score(test, () => "thuong"),
  baselineShuffledLabels: score(test, (n) => shuffled[test.indexOf(n)]),
};
// ===== Từ đầu tới cuối: web TỰ tách nốt (TechniqueSegmenter) rồi nhận kỹ thuật, so với nhãn theo onset (±100 ms). =====
// Nốt báo thừa chỉ tính khi nốt tìm được bắt đầu trong một nốt nhãn ĐƠN ÂM (micro chỉ nhận đơn âm - giới hạn đã biết).
function e2e(dirs, segP, techP) {
  const counts = Object.fromEntries(TARGETS.map((c) => [c, { tp: 0, fp: 0, fn: 0 }]));
  let labeledMono = 0;
  let matchedMono = 0;
  for (const dir of dirs.split(",")) {
    for (const [key, { audio, notes }] of cache) {
      if (!key.startsWith(`${dir}/`)) continue;
      const segger = new tech.TechniqueSegmenter(segP, techP);
      const segs = [];
      for (const f of audio) {
        const s = segger.push(f);
        if (s) segs.push(s);
      }
      const last = segger.flush();
      if (last) segs.push(last);
      const mono = notes.filter((n) => n.mono);
      const used = new Set();
      for (const n of mono) {
        labeledMono++;
        const label = IPT[n.ipt] ?? "khac";
        let best = -1;
        for (let i = 0; i < segs.length; i++) {
          if (used.has(i) || Math.abs(segs[i].start - n.onset) > 0.1) continue;
          if (best < 0 || Math.abs(segs[i].start - n.onset) < Math.abs(segs[best].start - n.onset)) best = i;
        }
        const pred = best >= 0 ? segs[best].technique : null;
        if (best >= 0) {
          used.add(best);
          matchedMono++;
        }
        for (const c of TARGETS) {
          if (label === c && pred === c) counts[c].tp++;
          else if (label === c) counts[c].fn++;
          else if (pred === c) counts[c].fp++;
        }
      }
      // Nốt tìm được KHÔNG khớp nốt nhãn nào nhưng nằm trong vùng đơn âm: tính là báo thừa.
      segs.forEach((sg, i) => {
        if (used.has(i) || !TARGETS.includes(sg.technique)) return;
        if (mono.some((n) => sg.start >= n.onset - 0.1 && sg.start <= n.offset)) counts[sg.technique].fp++;
      });
    }
  }
  const out = { onsetRecallMono: +(matchedMono / labeledMono).toFixed(3) };
  for (const c of TARGETS) {
    const { tp, fp, fn } = counts[c];
    const P = tp + fp ? tp / (tp + fp) : 0;
    const R = tp + fn ? tp / (tp + fn) : 0;
    out[c] = { support: tp + fn, predicted: tp + fp, P: +P.toFixed(3), R: +R.toFixed(3), F: +(P + R ? (2 * P * R) / (P + R) : 0).toFixed(3) };
  }
  return out;
}

let bestSeg = null;
for (const attackDb of [3, 4, 6, 8, 10])
  for (const attackLookbackSec of [0.05, 0.08, 0.12])
    for (const gapSec of [0.05, 0.1, 0.2])
    for (const jumpSemitones of [0.5, 0.7, 1, 1.5, Infinity]) {
      const segP = { attackDb, attackLookbackSec, gapSec, jumpSemitones };
      const s = e2e(args.tune, segP, best.p);
      const m = macro(s, present);
      if (!bestSeg || m > bestSeg.m) bestSeg = { p: segP, m, s };
    }
result.e2e = {
  chosenSegmenter: bestSeg.p,
  tune: bestSeg.s,
  test: e2e(args.test, bestSeg.p, best.p),
};

if (args.out) fs.writeFileSync(args.out, JSON.stringify({ ...result, testNotes: test }, null, 1));
console.log(JSON.stringify(result, null, 1));

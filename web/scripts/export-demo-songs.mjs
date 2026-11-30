// Xuất bài demo (nguồn duy nhất: src/lib/song/demoSongs.ts) ra JSON cho server seed vào CSDL.
// Cần bài demo tồn tại trong CSDL thì buổi tập với bài demo mới lưu được (PracticeSession.song_id là khóa ngoại).
// Chạy: npm run export-demo
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { DEMO_SONGS } = await import(pathToFileURL(resolve(here, "../src/lib/song/demoSongs.ts")).href);
const songs = DEMO_SONGS.map((d) => d.build());
const out = resolve(here, "../../server/seed/demo-songs.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(songs, null, 1), "utf8");
console.log(`Đã ghi ${songs.length} bài demo vào ${out}`);
for (const s of songs) console.log(` - ${s.id}: ${s.meta.title}, ${s.tracks.reduce((n, t) => n + t.notes.length, 0)} nốt`);

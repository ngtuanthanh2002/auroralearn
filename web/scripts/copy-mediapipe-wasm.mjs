// Copy file wasm của @mediapipe/tasks-vision vào public/ để tự host (khớp đúng phiên bản package, không phụ thuộc CDN).
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const dst = join(root, "public", "mediapipe", "wasm");

if (!existsSync(src)) {
  console.error(`[copy-mediapipe-wasm] Không tìm thấy ${src}. Hãy chạy npm install.`);
  process.exit(1);
}
mkdirSync(dst, { recursive: true });
cpSync(src, dst, { recursive: true });
console.log(`[copy-mediapipe-wasm] Đã copy wasm → ${dst}`);

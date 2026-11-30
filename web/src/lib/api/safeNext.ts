/**
 * Kiểm tham số `?next=` trước khi chuyển trang sau đăng nhập.
 *
 * Chỉ nhận đường dẫn NỘI BỘ. Kiểm `startsWith("/")` là không đủ: `//evil.com` (URL không ghi giao thức) và `/\evil.com`
 * (trình duyệt đổi `\` thành `/`) đều bắt đầu bằng `/` nhưng trỏ sang tên miền khác, router Next sẽ `location.assign`
 * sang đó -> trang giả mạo nhận người dùng vừa đăng nhập thật.
 */
const ORIGIN = "https://aurora.invalid";

export function safeNextPath(raw: string | null | undefined, fallback: string): string {
  if (!raw || raw[0] !== "/" || raw.length > 2048) return fallback;
  // Ký tự điều khiển (tab, xuống dòng) bị trình duyệt bỏ đi khi phân tích URL nên có thể che `//`.
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return fallback;
  if (raw.startsWith("//")) return fallback;
  let url: URL;
  try {
    url = new URL(raw, ORIGIN);
  } catch {
    return fallback;
  }
  if (url.origin !== ORIGIN) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}

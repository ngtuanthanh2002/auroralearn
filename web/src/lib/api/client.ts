import { getDemoSong } from "@/lib/song/demoSongs";
import type { Song } from "@/lib/song/types";

/** Backend FastAPI (server/). Cấu hình qua NEXT_PUBLIC_API_URL. */
export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

const TOKEN_KEY = "pianoai.token";
export const USER_KEY = "pianoai.user";
/** Đổi tài khoản (đăng nhập/đăng xuất) -> header và các hook đọc lại localStorage. */
export const AUTH_EVENT = "pianoai-auth";
/** Server trả 401 dù đã gửi token -> phiên hết hạn, HeaderAuth đưa về trang đăng nhập. */
export const AUTH_EXPIRED_EVENT = "pianoai-auth-expired";

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* localStorage bị chặn */
  }
}

/** Xóa token + hồ sơ đang lưu và báo cho mọi component đang nghe. */
export function clearAuth(): void {
  setToken(null);
  try {
    localStorage.removeItem(USER_KEY);
  } catch {
    /* localStorage bị chặn */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTH_EVENT));
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** FastAPI trả `detail` là chuỗi (HTTPException) hoặc mảng lỗi validate `[{loc, msg, type}]`. */
function formatDetail(detail: unknown): string | null {
  if (detail === undefined || detail === null) return null;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const msgs = detail.map((d) => (d && typeof d === "object" && "msg" in d ? String((d as { msg: unknown }).msg) : JSON.stringify(d)));
    return msgs.join("; ");
  }
  if (typeof detail === "object" && "message" in detail) return String((detail as { message: unknown }).message);
  return JSON.stringify(detail);
}

/**
 * Ở các endpoint này 401 nghĩa là email hoặc mật khẩu vừa gõ sai, không phải token hết hạn. Người đang đăng nhập gõ sai
 * ở trang đăng nhập (đổi tài khoản) không được bị xóa phiên hiện tại.
 */
const CREDENTIAL_PATHS = new Set(["/auth/login", "/auth/register"]);

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await apiRequest(path, init);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Danh sách có phân trang: máy chủ trả tổng số trong header `X-Total-Count` (null nếu máy chủ cũ chưa có). */
export async function apiFetchPage<T>(path: string): Promise<{ items: T[]; total: number | null }> {
  const res = await apiRequest(path, {});
  const raw = res.headers.get("X-Total-Count");
  const total = raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
  return { items: (await res.json()) as T[], total };
}

/** Tải một ảnh từ API kèm token (thẻ <img> không gửi được Authorization, ảnh của bài riêng tư sẽ 404) -> object URL.
 * Người gọi phải `URL.revokeObjectURL` khi không dùng nữa. `path` là đường dẫn máy chủ trả, bắt đầu bằng /api. */
export async function fetchImageUrl(path: string): Promise<string> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_BASE_URL}${path}`, { headers });
  if (!res.ok) throw new ApiError(res.status, res.statusText);
  return URL.createObjectURL(await res.blob());
}

/** Gửi request và đổi lỗi HTTP thành ApiError (dùng chung cho apiFetch / apiFetchPage). */
async function apiRequest(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, `Không kết nối được máy chủ (${API_BASE_URL}).`);
  }
  if (!res.ok) {
    if (res.status === 401 && token && !CREDENTIAL_PATHS.has(path)) {
      // Token hết hạn hoặc bị thu hồi giữa chừng: đăng xuất ngay thay vì để người dùng thao tác tiếp rồi lỗi tiếp.
      clearAuth();
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    let message = res.statusText;
    try {
      const body = (await res.json()) as { detail?: unknown };
      message = formatDetail(body.detail) ?? message;
    } catch {
      /* body không phải JSON */
    }
    throw new ApiError(res.status, message);
  }
  return res;
}

/** Tải file từ API kèm token (link <a> thường không gửi được Authorization -> bài riêng tư sẽ 404). */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_BASE_URL}/api${path}`, { headers });
  if (!res.ok) throw new ApiError(res.status, res.status === 404 ? "Không tìm thấy bài hát" : res.statusText);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Tải nội dung dạng chữ (ví dụ MusicXML) có kèm token nếu đã đăng nhập. */
export async function fetchText(path: string): Promise<string> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api${path}`, { headers });
  } catch {
    throw new ApiError(0, "Không kết nối được máy chủ");
  }
  if (!res.ok) throw new ApiError(res.status, res.status === 404 ? "Không tìm thấy bài hát" : res.statusText);
  return res.text();
}

/** Bài demo tích hợp sẵn được ưu tiên; còn lại lấy từ server. */
export async function loadSong(id: string): Promise<Song> {
  const demo = getDemoSong(id);
  if (demo) return demo;
  return apiFetch<Song>(`/songs/${encodeURIComponent(id)}`);
}

import { API_BASE_URL, ApiError, getToken } from "@/lib/api/client";

/**
 * Trợ lý trong web. Câu trả lời về theo kiểu chảy chữ (SSE) nên không dùng `apiFetch` được:
 * `apiFetch` đọc trọn phản hồi rồi mới trả về, còn ở đây cần đọc từng mẩu.
 *
 * Khóa API của nhà cung cấp KHÔNG bao giờ xuống trình duyệt: web chỉ gọi `/api/chat` của máy chủ mình.
 */

export interface ChatStatus {
  enabled: boolean;
  quota: number;
  remaining: number;
  signedIn?: boolean;
  /** Lượt đang dùng (máy chủ từ 2026-11-19): dùng thử 10 lượt cả đời, kỳ Premium, Education (không có), khách. */
  kind?: "trial" | "premium" | "education" | "guest" | "admin";
  /** Câu báo khi không còn lượt. */
  limitMessage?: string | null;
}

export async function getChatStatus(): Promise<ChatStatus> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_BASE_URL}/api/chat/status`, { headers });
  if (!res.ok) throw new ApiError(res.status, res.statusText);
  return (await res.json()) as ChatStatus;
}

/** Mã cuộc trò chuyện: giữ trong localStorage để mở lại trang vẫn nối tiếp được mạch hội thoại. */
const SESSION_KEY = "pianoai.chat.session";

export function chatSessionId(): string {
  try {
    const saved = localStorage.getItem(SESSION_KEY);
    if (saved && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) return saved;
  } catch {
    /* localStorage bị chặn */
  }
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(SESSION_KEY, id);
  } catch {
    /* localStorage bị chặn: vẫn chat được, chỉ là tải lại trang thì mất mạch */
  }
  return id;
}

/** Bắt đầu cuộc trò chuyện mới (nút "Hỏi câu khác"). */
export function resetChatSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* bỏ qua */
  }
}

export interface AskOptions {
  message: string;
  sessionId: string;
  path?: string;
  signal?: AbortSignal;
  onDelta: (text: string) => void;
}

/**
 * Gửi câu hỏi và gọi `onDelta` mỗi khi có thêm chữ. Ném `ApiError` nếu máy chủ từ chối (hết lượt, chưa bật...).
 * Lỗi xảy ra GIỮA CHỪNG được máy chủ gửi trong dòng `{"error": ...}` và ném ra ở đây thành Error thường.
 */
export async function askAurora({ message, sessionId, path, signal, onDelta }: AskOptions): Promise<void> {
  const headers = new Headers({ "Content-Type": "application/json" });
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({ message, sessionId, path }),
      signal,
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    throw new ApiError(0, "Không kết nối được máy chủ.");
  }

  if (!res.ok || !res.body) {
    let detail = res.statusText;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* không phải JSON */
    }
    throw new ApiError(res.status, detail);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // Mỗi sự kiện SSE kết thúc bằng một dòng trống.
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      for (const line of part.split("\n")) {
        if (!line.startsWith("data:")) continue;
        let payload: { delta?: string; error?: string; done?: boolean };
        try {
          payload = JSON.parse(line.slice(5).trim()) as typeof payload;
        } catch {
          continue;
        }
        if (payload.error) throw new Error(payload.error);
        if (payload.delta) onDelta(payload.delta);
      }
    }
  }
}

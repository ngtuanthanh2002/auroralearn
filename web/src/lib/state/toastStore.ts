import { create } from "zustand";

/**
 * Thông báo nổi (toast) dùng chung cho cả web: đăng nhập, lưu bài, cấp gói, xóa bài...
 *
 * Trước 2026-09-20 mỗi trang tự hiện một dòng chữ ở chỗ khác nhau (có trang không hiện gì), nên người dùng bấm xong
 * không biết việc đã chạy hay chưa. Store nằm ngoài React để gọi được từ hàm thường (`toast.success(...)`).
 */
export type ToastKind = "success" | "error" | "info";

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  /** Mili giây trước khi tự ẩn. 0 = chỉ ẩn khi người dùng bấm đóng. */
  duration: number;
}

interface ToastState {
  toasts: Toast[];
  push: (kind: ToastKind, message: string, duration?: number) => number;
  dismiss: (id: number) => void;
}

/** Lỗi để lâu hơn: người dùng cần thời gian đọc rồi xử lý. */
const DEFAULT_MS: Record<ToastKind, number> = { success: 3500, error: 6000, info: 4500 };
/** Nhiều hơn thì bỏ cái cũ nhất, tránh phủ kín màn hình khi một thao tác bắn nhiều thông báo. */
const MAX_VISIBLE = 4;

let nextId = 1;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (kind, message, duration) => {
    const id = nextId++;
    const item: Toast = { id, kind, message, duration: duration ?? DEFAULT_MS[kind] };
    set((s) => {
      // Cùng nội dung đang hiện thì không nhân đôi (bấm hai lần, hoặc hai chỗ cùng báo một lỗi).
      const same = s.toasts.find((t) => t.message === message && t.kind === kind);
      if (same) return s;
      return { toasts: [...s.toasts, item].slice(-MAX_VISIBLE) };
    });
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

/** Gọi được từ mọi nơi, kể cả ngoài component. */
export const toast = {
  success: (message: string, duration?: number) => useToastStore.getState().push("success", message, duration),
  error: (message: string, duration?: number) => useToastStore.getState().push("error", message, duration),
  info: (message: string, duration?: number) => useToastStore.getState().push("info", message, duration),
  dismiss: (id: number) => useToastStore.getState().dismiss(id),
};

/** Lấy lời nhắn dễ đọc từ một lỗi bất kỳ (ApiError đã có sẵn câu tiếng Việt của server). */
export function errorMessage(e: unknown, fallback = "Có lỗi xảy ra, vui lòng thử lại."): string {
  if (e instanceof Error && e.message) return e.message;
  const text = typeof e === "string" ? e : "";
  return text || fallback;
}

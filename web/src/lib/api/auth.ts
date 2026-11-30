"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { apiFetch, ApiError, AUTH_EVENT, clearAuth, getToken, setToken, USER_KEY } from "./client";

/** Theo server/app/routers/auth.py: user_to_dict + _token_response. */
export interface AuthUser {
  id: string;
  email: string;
  isAdmin: boolean;
  /** Đã bấm liên kết trong thư xác minh chưa. Không chặn đăng nhập, chỉ để nhắc. */
  emailVerified: boolean;
  /** Biệt danh trên bảng xếp hạng mini game; null khi chưa đặt. */
  nickname?: string | null;
  /** Tài khoản đã liên kết Google; có thể chưa có mật khẩu dùng được. */
  googleLinked?: boolean;
  createdAt: string;
}

interface TokenResponse {
  accessToken: string;
  tokenType: string;
  user: AuthUser;
}

const EVENT = AUTH_EVENT;

function readUserRaw(): string | null {
  try {
    return localStorage.getItem(USER_KEY);
  } catch {
    return null;
  }
}

function writeUser(user: AuthUser | null): void {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* localStorage bị chặn */
  }
  window.dispatchEvent(new Event(EVENT));
}

async function authenticate(path: "/auth/login" | "/auth/register", email: string, password: string): Promise<AuthUser> {
  const res = await apiFetch<TokenResponse>(path, { method: "POST", body: JSON.stringify({ email, password }) });
  setToken(res.accessToken);
  writeUser(res.user);
  return res.user;
}

/** Client ID Google do máy chủ cấu hình; null là chưa bật đăng nhập Google. */
export const getGoogleClientId = () => apiFetch<{ clientId: string | null }>("/auth/google/config").then((r) => r.clientId);

export async function loginWithGoogle(credential: string): Promise<AuthUser> {
  const res = await apiFetch<TokenResponse>("/auth/google", { method: "POST", body: JSON.stringify({ credential }) });
  setToken(res.accessToken);
  writeUser(res.user);
  return res.user;
}

export const login = (email: string, password: string) => authenticate("/auth/login", email, password);
export const register = (email: string, password: string) => authenticate("/auth/register", email, password);

/** Dùng cho luồng đặt lại mật khẩu: server trả token mới, đăng nhập luôn không phải gõ lại. */
export function applySession(accessToken: string, user: AuthUser): void {
  setToken(accessToken);
  writeUser(user);
}

/** Máy chủ trả bản ghi người dùng mới (ví dụ sau khi đặt biệt danh): cập nhật bản lưu để mọi màn hình thấy ngay. */
export function updateStoredUser(user: AuthUser): void {
  writeUser(user);
}

export function logout(): void {
  clearAuth();
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Người dùng hiện tại (từ localStorage), tự kiểm lại token với server một lần khi mount. */
export function useAuth(): { user: AuthUser | null } {
  const raw = useSyncExternalStore(subscribe, readUserRaw, () => null);
  const user = useMemo(() => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthUser;
    } catch {
      return null;
    }
  }, [raw]);

  useEffect(() => {
    if (!getToken()) return;
    apiFetch<AuthUser>("/auth/me")
      .then((u) => {
        if (JSON.stringify(u) !== readUserRaw()) writeUser(u);
      })
      .catch((e: unknown) => {
        // Token hết hạn/không hợp lệ → đăng xuất; lỗi mạng thì giữ nguyên.
        if (e instanceof ApiError && e.status === 401) logout();
      });
  }, []);

  return { user };
}

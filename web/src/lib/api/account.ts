/** Quên mật khẩu và xác minh email. Theo `server/app/routers/auth.py`. */
import { apiFetch } from "./client";

interface OkMessage {
  ok: boolean;
  message: string;
}

export const forgotPassword = (email: string) =>
  apiFetch<OkMessage>("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) });

/** Trả về token đăng nhập mới: đặt lại mật khẩu xong là vào thẳng được. */
export const resetPassword = (token: string, newPassword: string) =>
  apiFetch<{ accessToken: string; user: unknown }>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, newPassword }),
  });

export const verifyEmail = (token: string) =>
  apiFetch<{ ok: boolean; email: string }>("/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token }),
  });

export const sendVerification = () => apiFetch<OkMessage>("/auth/send-verification", { method: "POST" });

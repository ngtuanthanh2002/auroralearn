"use client";

import { useEffect, useRef, useState } from "react";
import { getGoogleClientId, loginWithGoogle, type AuthUser } from "@/lib/api/auth";
import { errorMessage, toast } from "@/lib/state/toastStore";

/**
 * Nút Đăng nhập bằng Google (Google Identity Services, kiểu popup; API đọc từ js-reference ngày 2026-11-09).
 * Máy chủ chưa đặt GOOGLE_CLIENT_ID hoặc không tải được thư viện của Google thì không hiện gì, biểu mẫu email vẫn dùng được.
 */

interface GoogleId {
  initialize(config: { client_id: string; callback: (r: { credential: string }) => void }): void;
  renderButton(
    parent: HTMLElement,
    options: { type: "standard"; theme: "outline"; size: "large"; text: "continue_with"; shape: "pill"; logo_alignment: "center"; width: number; locale: string },
  ): void;
}
type GoogleWindow = Window & { google?: { accounts: { id: GoogleId } } };

const SCRIPT_URL = "https://accounts.google.com/gsi/client";
const MAX_BUTTON_WIDTH = 400; // giới hạn của renderButton
// Chính sách OAuth của Google không cho đăng nhập trong trình duyệt nhúng; link gửi qua Zalo, Facebook thường mở bằng loại này.
const IN_APP_BROWSER = /FBAN|FBAV|FB_IAB|Zalo|Instagram|TikTok|musical_ly|Line\//i;

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = SCRIPT_URL;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      scriptPromise = null;
      reject(new Error("Không tải được thư viện Google"));
    };
    document.head.appendChild(el);
  });
  return scriptPromise;
}

export function GoogleSignIn({ onSuccess }: { onSuccess: (user: AuthUser) => void }) {
  const holderRef = useRef<HTMLDivElement>(null);
  const onSuccessRef = useRef(onSuccess);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inApp = IN_APP_BROWSER.test(navigator.userAgent);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const clientId = await getGoogleClientId();
      if (!clientId) return;
      await loadScript();
      const api = (window as GoogleWindow).google?.accounts.id;
      const holder = holderRef.current;
      if (!alive || !api || !holder) return;
      api.initialize({
        client_id: clientId,
        callback: ({ credential }) => {
          setError(null);
          loginWithGoogle(credential)
            .then((user) => onSuccessRef.current(user))
            .catch((err: unknown) => {
              const msg = errorMessage(err);
              setError(msg);
              toast.error(`Đăng nhập Google không thành công: ${msg}`);
            });
        },
      });
      api.renderButton(holder, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "pill",
        logo_alignment: "center",
        width: Math.min(holder.clientWidth, MAX_BUTTON_WIDTH),
        locale: "vi",
      });
      setReady(true);
    })().catch(() => {
      /* Máy chủ cũ, mạng chặn Google: giữ nguyên biểu mẫu email. */
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className={ready ? "mt-5" : "h-0 overflow-hidden"} data-testid="google-signin">
      <div ref={holderRef} className="flex min-h-10 w-full justify-center" />
      {ready && inApp && <p className="mt-2 text-xs leading-relaxed text-amber-700">Nếu nút Google báo lỗi, hãy mở trang này bằng Chrome hoặc Safari.</p>}
      {error && (
        <p className="mt-2 text-xs text-rose-700" role="alert">
          {error}
        </p>
      )}
      {ready && (
        <p className="mt-5 flex items-center gap-3 text-xs text-ink-muted" aria-hidden>
          <span className="h-px flex-1 bg-line" />
          hoặc dùng email
          <span className="h-px flex-1 bg-line" />
        </p>
      )}
    </div>
  );
}

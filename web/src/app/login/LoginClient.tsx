"use client";

import { ArrowLeft, Camera, ChartLine, CircleAlert, Eye, EyeOff, LoaderCircle, Lock, Mail, Piano } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { GoogleSignIn } from "@/components/auth/GoogleSignIn";
import { AuroraWordmark } from "@/components/brand/AuroraLogo";
import { BeamedNotes, Headphones } from "@/components/genz/Instruments";
import { login, register } from "@/lib/api/auth";
import { safeNextPath } from "@/lib/api/safeNext";
import { errorMessage, toast } from "@/lib/state/toastStore";

/** Server (schemas.RegisterIn) đòi mật khẩu ít nhất 8 ký tự; chặn sớm ở đây để khỏi mất một vòng gọi. */
const MIN_PASSWORD = 8;

const HIGHLIGHTS = [
  {
    icon: Piano,
    title: "Chấm từng nốt, từng phách",
    body: "Nhận nốt từ đàn MIDI, micro hoặc bàn phím máy tính, chấm cả cao độ lẫn độ lệch nhịp.",
  },
  {
    icon: Camera,
    title: "Camera đọc ngón bấm",
    body: "Nhận ra ngón nào đang bấm phím nào, nhắc tư thế tay khi ngón chưa đúng.",
  },
  {
    icon: ChartLine,
    title: "Biết mình yếu chỗ nào",
    body: "Hồ sơ năng lực theo cao độ, quãng nhảy và trường độ, kèm đoạn nên luyện lại.",
  },
];

export default function LoginClient() {
  const router = useRouter();
  // ?tab=register: các nút "Tạo tài khoản" mở thẳng tab đăng ký.
  // Component này chỉ chạy ở trình duyệt (LoginLoader dùng ssr: false) nên đọc window được ngay.
  const [tab, setTab] = useState<"login" | "register">(() =>
    new URLSearchParams(window.location.search).get("tab") === "register" ? "register" : "login",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRegister = tab === "register";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isRegister && password.length < MIN_PASSWORD) {
      const msg = `Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.`;
      setError(msg);
      toast.error(msg);
      return;
    }
    setBusy(true);
    try {
      await (isRegister ? register(email, password) : login(email, password));
      toast.success(isRegister ? `Tạo tài khoản thành công. Xin chào ${email}.` : `Đăng nhập thành công. Xin chào ${email}.`);
      const next = new URLSearchParams(window.location.search).get("next");
      router.push(safeNextPath(next, "/progress"));
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(isRegister ? `Không tạo được tài khoản: ${msg}` : `Đăng nhập không thành công: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    // Vừa một màn hình (khách báo 19.09.26: to quá, tràn màn hình): cột trái hẹp, không còn ảnh chụp, chữ và ô nhập gọn lại.
    <div className="grid flex-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {/* Nửa trái (máy tính): nền navy, logo DUY NHẤT của trang */}
      <aside className="relative hidden overflow-hidden bg-stage lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-10 xl:px-16">
        <div className="staff-bg pointer-events-none absolute inset-0 opacity-[0.07]" aria-hidden />
        <div aria-hidden className="blob -left-40 -top-40 size-[34rem] [--blob:rgba(23,224,188,0.22)]" />
        <div aria-hidden className="blob -bottom-48 -right-40 size-[34rem] [--blob:rgba(255,122,26,0.16)]" />
        <div aria-hidden className="pointer-events-none absolute right-10 top-24 w-24 rotate-12 opacity-90">
          <div className="bob [--bob-dur:6.5s]">
            <Headphones className="h-auto w-full" />
          </div>
        </div>
        <div aria-hidden className="pointer-events-none absolute bottom-28 right-16 w-12 -rotate-12 opacity-80">
          <div className="bob [--bob-delay:1s] [--bob-dur:5s] [--bob-y:14px]">
            <BeamedNotes className="h-auto w-full" />
          </div>
        </div>
        <Link href="/" aria-label="Aurora, về trang chủ" className="relative self-start">
          <AuroraWordmark className="h-10 w-auto" wordColor="#ffffff" keyColor="#17e0bc" />
        </Link>

        <div className="relative max-w-md py-10">
          <h2 className="font-display text-[2.25rem] font-extrabold leading-[1.1] tracking-[-0.025em] text-white 2xl:text-[2.6rem]">
            Luyện đàn có AI kèm, <span className="text-aurora pr-[0.06em] font-serif font-semibold italic">chấm từng nốt</span>, từng phách.
          </h2>
          <p className="mt-4 text-sm leading-[1.8] text-on-stage-muted">
            Tài khoản giữ lại lịch sử luyện tập, hồ sơ năng lực và các bài giáo viên giao cho bạn.
          </p>
          <ul className="mt-8 flex flex-col gap-4 border-t border-white/10 pt-7">
            {HIGHLIGHTS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-3.5">
                <Icon className="mt-0.5 size-4.5 shrink-0 text-mint" aria-hidden />
                <div>
                  <p className="text-sm font-semibold text-on-stage">{title}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-on-stage-muted">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-on-stage-muted">© {new Date().getFullYear()} Aurora</p>
      </aside>

      {/* Nửa phải: biểu mẫu */}
      <div className="flex flex-col px-5 py-6 sm:px-10 lg:px-14 lg:py-8">
        <div className="flex items-center justify-between gap-4">
          {/* Màn hình hẹp không có nửa trái: logo đặt ở đây (vẫn chỉ MỘT logo trên màn hình) */}
          <Link href="/" aria-label="Aurora, về trang chủ" className="lg:invisible">
            <AuroraWordmark className="h-9 w-auto" />
          </Link>
          <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-ink-muted transition hover:text-brand">
            <ArrowLeft className="size-4" aria-hidden />
            Về trang chủ
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-8">
          <p className={`kicker ${isRegister ? "kicker-flame" : ""}`}>{isRegister ? "Free · 30 giây là xong" : "Welcome back"}</p>
          <h1 className="mt-4 font-display text-[2rem] font-extrabold leading-tight tracking-[-0.02em] text-ink md:text-[2.4rem]">
            {isRegister ? "Tạo tài khoản" : "Chào mừng trở lại"}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
            {isRegister
              ? "Miễn phí nha. Lưu tiến độ, nhận gợi ý đúng điểm yếu của bạn và vào lớp giáo viên mở."
              : "Đăng nhập để chiến tiếp phần đang luyện dở và xem bài được giao."}
          </p>

          <div className="mt-7 grid grid-cols-2 rounded-full bg-surface-2 p-1" role="tablist" aria-label="Đăng nhập hoặc đăng ký">
            {(["login", "register"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => {
                  setTab(t);
                  setError(null);
                }}
                className={`rounded-full py-2.5 text-sm font-bold transition ${
                  tab === t ? "bg-brand text-white shadow-[0_8px_20px_-10px_rgba(14,24,111,0.7)]" : "text-ink-muted hover:text-ink"
                }`}
              >
                {t === "login" ? "Đăng nhập" : "Đăng ký"}
              </button>
            ))}
          </div>

          <GoogleSignIn
            onSuccess={(user) => {
              toast.success(`Đăng nhập thành công. Xin chào ${user.email}.`);
              router.push(safeNextPath(new URLSearchParams(window.location.search).get("next"), "/progress"));
            }}
          />

          <form onSubmit={submit} className="mt-5 flex flex-col gap-4">
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium text-ink">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-ink-muted" aria-hidden />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="ban@vidu.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-full border border-line bg-surface py-2.5 pl-11 pr-3.5 text-sm text-ink outline-none transition placeholder:text-ink-muted/60 focus:border-brand focus:ring-4 focus:ring-brand/10"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <label htmlFor="login-password" className="block text-sm font-medium text-ink">
                  Mật khẩu
                  {isRegister && <span className="ml-1.5 font-normal text-ink-muted">ít nhất {MIN_PASSWORD} ký tự</span>}
                </label>
                {!isRegister && (
                  <Link href="/forgot-password" className="text-sm font-semibold text-brand hover:underline">
                    Quên mật khẩu?
                  </Link>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-ink-muted" aria-hidden />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  // Báo phím Caps Lock: lý do hay gặp nhất khi gõ đúng mật khẩu mà vẫn bị từ chối.
                  onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                  onBlur={() => setCapsLock(false)}
                  className="w-full rounded-full border border-line bg-surface py-2.5 pl-11 pr-12 text-sm text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition hover:bg-surface-2 hover:text-ink"
                >
                  {showPassword ? <EyeOff className="size-4.5" aria-hidden /> : <Eye className="size-4.5" aria-hidden />}
                </button>
              </div>
              {capsLock && (
                <p className="mt-2 text-xs text-amber-700">Phím Caps Lock đang bật.</p>
              )}
            </div>

            {error && (
              <p className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>{error}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-1 inline-flex items-center justify-center gap-2 rounded-full bg-brand py-3 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
            >
              {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {busy ? "Đang xử lý" : isRegister ? "Tạo tài khoản" : "Đăng nhập"}
            </button>
          </form>

          {isRegister && (
            <p className="mt-4 text-xs leading-relaxed text-ink-muted">
              Sau khi đăng ký, một thư xác minh được gửi tới hộp thư của bạn. Xác minh xong mới lấy lại được mật khẩu
              khi quên, và mới nhận được thông báo khi giáo viên giao bài.
            </p>
          )}

          <p className="mt-6 border-t border-line pt-5 text-sm text-ink-muted">
            Chưa muốn tạo tài khoản?{" "}
            <Link href="/play" className="font-semibold text-brand hover:underline">
              Chơi thử bàn phím ngay
            </Link>
          </p>
        </div>

        <p className="text-center text-xs text-ink-muted">
          Khi tiếp tục, bạn đồng ý với{" "}
          <Link href="/dieu-khoan" className="underline hover:text-ink">
            Điều khoản sử dụng
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

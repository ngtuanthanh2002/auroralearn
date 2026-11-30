"use client";

import { ArrowUp, RotateCcw, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { askAurora, chatSessionId, getChatStatus, resetChatSession, type ChatStatus } from "@/lib/api/chat";
import { useAuth } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import {
  bubbleSide,
  clampOffset,
  DRAG_THRESHOLD,
  dragOffset,
  panelPlacement,
  parseOffset,
  type Offset,
} from "@/lib/ui/floatingPosition";

/**
 * Trợ lý Aurora: nút hình linh vật ở góc phải, bấm vào mở khung chat ngay trong trang (khách yêu cầu 2026-09-20).
 *
 * Khung chat biết người dùng đang ở trang nào (gửi kèm đường dẫn) nên trả lời được câu "chỗ này dùng sao".
 * Câu trả lời chảy từng chữ để không phải ngồi nhìn màn hình trống.
 *
 * Kéo thả (khách 2026-11-22: "cho hắn di chuyển được trong web, tại cái dòng chữ nó vướng"): giữ linh vật rồi kéo tới
 * chỗ khác, vị trí lưu theo máy (`POS_KEY`, khoảng cách tới mép phải và mép dưới, xem lib/ui/floatingPosition.ts).
 * Khung chat mở ngay trên linh vật ở vị trí mới. Lời mời chào chỉ hiện một lần và tự ẩn sau `TIP_AUTO_HIDE_MS`.
 */

interface Msg {
  id: number;
  role: "user" | "bot";
  text: string;
  /** Đang nhận chữ về (chỉ có ở tin của trợ lý). */
  streaming?: boolean;
  error?: boolean;
}

const TRANSCRIPT_KEY = "pianoai.chat.transcript";
const TIP_KEY = "pianoai.chat.tip-seen";
const POS_KEY = "pianoai.chat.pos";
/** Lời mời chào tự ẩn sau bấy nhiêu mili giây (trước đây nằm lại cho tới khi bấm X, che bàn phím). */
const TIP_AUTO_HIDE_MS = 8000;
/** Kích thước nút linh vật (px): size-16 dưới 640 px, size-[4.5rem] từ 640 px. */
const MASCOT_SIZE_SMALL = 64;
const MASCOT_SIZE_LARGE = 72;
const PANEL_WIDTH = 384; // sm:w-96
/** Vị trí mặc định: bottom-4 right-4 (16 px) dưới 640 px, bottom-6 right-6 (24 px) từ 640 px. */
const DEFAULT_OFFSET_SMALL: Offset = { right: 16, bottom: 16 };
const DEFAULT_OFFSET_LARGE: Offset = { right: 24, bottom: 24 };

function loadOffset(): Offset | null {
  try {
    return parseOffset(localStorage.getItem(POS_KEY));
  } catch {
    return null;
  }
}

function readViewport(): { w: number; h: number } {
  return { w: window.innerWidth, h: window.innerHeight };
}
/** Gợi ý mặc định, dùng khi trang hiện tại không có gợi ý riêng. */
const DEFAULT_SUGGESTIONS = ["Aurora dùng để làm gì?", "Bắt đầu học từ đâu?", "Có cần đàn thật không?"];

/** Gợi ý theo trang: hỏi đúng thứ người dùng đang nhìn thấy. */
const SUGGESTIONS: { prefix: string; items: string[] }[] = [
  { prefix: "/learn", items: ["Sao bấm phím mà nốt không chạy?", "Chế độ Chờ nốt khác Chấm điểm thế nào?", "Bật camera kiểu gì?"] },
  { prefix: "/upload", items: ["Bộ khóa là gì, chọn sao cho đúng?", "Nhập bài từ ảnh sheet có chính xác không?", "File nào nhập được?"] },
  { prefix: "/play", items: ["Chơi bằng bàn phím máy tính thế nào?", "Kết nối đàn MIDI ra sao?", "Đàn tranh chơi kiểu gì?"] },
  { prefix: "/pricing", items: ["Gói Free khác Premium chỗ nào?", "Mua gói bằng cách nào?", "Gói Pay-per-song là gì?"] },
  { prefix: "/classes", items: ["Vào lớp bằng mã ở đâu?", "Bài giao chấm kiểu gì?", "Làm sao biết đã đạt bài?"] },
  { prefix: "/teach", items: ["Tạo lớp và giao bài thế nào?", "Học sinh nộp bài ra sao?", "Xem kết quả lớp ở đâu?"] },
  { prefix: "/progress", items: ["Điểm được tính thế nào?", "Ô nhịp yếu nghĩa là gì?", "Đổi mật khẩu ở đâu?"] },
  { prefix: "/co-ban", items: ["Người mới nên học gì trước?", "Nốt trên khuông đọc thế nào?", "Hợp âm cơ bản gồm những gì?"] },
  { prefix: "/library", items: ["Bài của tôi ai xem được?", "Tải bài lên bằng cách nào?", "Sửa nốt sai ở đâu?"] },
];

/** Đoạn hội thoại đang mở của tab này (tải lại trang vẫn còn). */
function loadTranscript(): Msg[] {
  try {
    const saved = sessionStorage.getItem(TRANSCRIPT_KEY);
    const rows = saved ? (JSON.parse(saved) as Msg[]) : [];
    // Tin đang chảy dở lúc tải lại trang thì bỏ trạng thái "đang gõ".
    return Array.isArray(rows) ? rows.map((m) => ({ ...m, streaming: false })) : [];
  } catch {
    return [];
  }
}

function suggestionsFor(path: string): string[] {
  return SUGGESTIONS.find((s) => path.startsWith(s.prefix))?.items ?? DEFAULT_SUGGESTIONS;
}

/**
 * Hiện câu trả lời: chỉ đổi `**đậm**` thành chữ đậm và đường dẫn nội bộ (/library) thành liên kết bấm được.
 * Không dùng dangerouslySetInnerHTML: mọi thứ khác giữ nguyên dạng chữ thuần nên không chèn được HTML lạ.
 */
function renderAnswer(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const pattern = /\*\*(.+?)\*\*|(\/[a-z0-9-]+(?:\/[A-Za-z0-9._-]+)*)/g;
  let last = 0;
  let key = 0;
  for (let m = pattern.exec(text); m !== null; m = pattern.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      out.push(
        <strong key={key++} className="font-semibold text-ink">
          {m[1]}
        </strong>,
      );
    } else if (m[2] !== undefined) {
      out.push(
        <Link key={key++} href={m[2]} className="font-medium text-brand underline underline-offset-2">
          {m[2]}
        </Link>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Dòng chú thích lượt còn lại theo loại lượt (khách 2026-11-19: dùng thử 10 lượt cả đời, Premium theo kỳ). */
function remainingLabel(status: ChatStatus): string | null {
  if (status.kind === "admin") return null;
  if (status.kind === "premium") return `Còn ${status.remaining}/${status.quota} lượt hỏi của kỳ Premium.`;
  if (status.kind === "trial") return `Còn ${status.remaining}/${status.quota} lượt hỏi dùng thử.`;
  return `Còn ${status.remaining} lượt hỏi.`;
}

export function ChatWidget() {
  const pathname = usePathname() ?? "/";
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [status, setStatus] = useState<ChatStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [showTip, setShowTip] = useState(false);
  // Đọc lại đoạn hội thoại của tab ngay khi dựng (component này chỉ chạy ở trình duyệt), không setState trong effect.
  const [initial] = useState(loadTranscript);
  const [messages, setMessages] = useState<Msg[]>(initial);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const nextId = useRef(initial.length + 1);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Vị trí linh vật do người dùng kéo tới (null = góc mặc định) và cỡ khung nhìn để kẹp vị trí.
  const [offset, setOffset] = useState<Offset | null>(loadOffset);
  const [viewport, setViewport] = useState(readViewport);
  const drag = useRef<{ pointerId: number; startX: number; startY: number; from: Offset; moved: boolean } | null>(null);
  const wide = viewport.w >= 640;
  const mascotSize = wide ? MASCOT_SIZE_LARGE : MASCOT_SIZE_SMALL;
  const mascotOffset = clampOffset(
    offset ?? (wide ? DEFAULT_OFFSET_LARGE : DEFAULT_OFFSET_SMALL),
    mascotSize,
    viewport.w,
    viewport.h,
  );
  const tipSide = bubbleSide(mascotOffset, mascotSize, viewport.w);
  const panelHeight = Math.min(544, viewport.h - 160);
  const panelOffset = panelPlacement(mascotOffset, mascotSize, viewport.w, viewport.h, PANEL_WIDTH, panelHeight);

  useEffect(() => {
    const onResize = () => setViewport(readViewport());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Trạng thái trợ lý: chưa cấu hình khóa thì không vẽ gì cả. Hỏi lại khi đăng nhập / đăng xuất (lượt gắn với tài khoản).
  useEffect(() => {
    let alive = true;
    getChatStatus()
      .then((s) => alive && setStatus(s))
      .catch(() => alive && setStatus({ enabled: false, quota: 0, remaining: 0 }));
    return () => {
      alive = false;
    };
  }, [userId]);

  const dismissTip = useCallback(() => {
    setShowTip(false);
    try {
      localStorage.setItem(TIP_KEY, "1");
    } catch {
      /* bỏ qua */
    }
  }, []);

  // Lời mời chào lần đầu, hiện sau vài giây để không chen ngang lúc trang vừa mở.
  useEffect(() => {
    let seen = true;
    try {
      seen = Boolean(localStorage.getItem(TIP_KEY));
    } catch {
      /* localStorage bị chặn */
    }
    if (seen) return;
    const timer = setTimeout(() => setShowTip(true), 6000);
    return () => clearTimeout(timer);
  }, []);

  // Lời mời chào tự ẩn, và coi như đã xem để lần sau không hiện lại.
  useEffect(() => {
    if (!showTip) return;
    const timer = setTimeout(() => dismissTip(), TIP_AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [showTip, dismissTip]);

  useEffect(() => {
    try {
      sessionStorage.setItem(TRANSCRIPT_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      /* bỏ qua */
    }
  }, [messages]);

  // Luôn cuộn xuống tin mới nhất.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const saveOffset = useCallback((o: Offset) => {
    try {
      localStorage.setItem(POS_KEY, JSON.stringify(o));
    } catch {
      /* bỏ qua */
    }
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, from: mascotOffset, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    d.moved = true;
    setOffset(dragOffset(d.from, dx, dy, mascotSize, viewport.w, viewport.h));
  };
  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (d.moved) {
      saveOffset(dragOffset(d.from, e.clientX - d.startX, e.clientY - d.startY, mascotSize, viewport.w, viewport.h));
      dismissTip();
    }
    // Giữ `moved` tới sự kiện click ngay sau đó để không mở khung chat khi vừa kéo xong.
    setTimeout(() => {
      drag.current = null;
    }, 0);
  };
  const onMascotClick = () => {
    if (drag.current?.moved) return;
    setOpen((v) => !v);
    dismissTip();
  };

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || busy) return;
      setInput("");
      setBusy(true);
      const botId = nextId.current + 1;
      setMessages((prev) => [
        ...prev,
        { id: nextId.current, role: "user", text: message },
        { id: botId, role: "bot", text: "", streaming: true },
      ]);
      nextId.current += 2;

      const append = (piece: string) =>
        setMessages((prev) => prev.map((m) => (m.id === botId ? { ...m, text: m.text + piece } : m)));
      try {
        await askAurora({ message, sessionId: chatSessionId(), path: pathname, onDelta: append });
        setMessages((prev) => prev.map((m) => (m.id === botId ? { ...m, streaming: false } : m)));
        setStatus((s) => (s ? { ...s, remaining: Math.max(0, s.remaining - 1) } : s));
      } catch (e) {
        const limited = e instanceof ApiError && (e.status === 429 || e.status === 401);
        const msg = limited
          ? (e as ApiError).message
          : e instanceof Error && e.message
            ? e.message
            : "Trợ lý đang bận, bạn thử lại sau nhé.";
        setMessages((prev) => prev.map((m) => (m.id === botId ? { ...m, text: msg, streaming: false, error: true } : m)));
        // Hết lượt / chưa đăng nhập: khóa ô nhập và hiện lời giải thích thay cho ô nhập.
        if (limited) setStatus((s) => (s ? { ...s, remaining: 0, limitMessage: msg } : s));
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy, pathname],
  );

  const startOver = () => {
    resetChatSession();
    setMessages([]);
    nextId.current = 1;
  };

  if (!status?.enabled) return null;

  return (
    <>
      {/* Nút linh vật */}
      <div
        data-chat-widget
        className={`fixed z-50 flex items-end gap-2 print:hidden ${tipSide === "right" ? "flex-row-reverse" : ""}`}
        style={{ right: mascotOffset.right, bottom: mascotOffset.bottom }}
      >
        <AnimatePresence>
          {showTip && !open && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className={`relative mb-2 max-w-52 rounded-2xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink shadow-lg ${
                tipSide === "right" ? "rounded-bl-sm" : "rounded-br-sm"
              }`}
            >
              Chỗ nào chưa rõ thì hỏi mình nhé.
              <button
                type="button"
                onClick={dismissTip}
                aria-label="Ẩn lời nhắc"
                className="absolute -right-1.5 -top-1.5 rounded-full border border-line bg-white p-0.5 text-ink-muted hover:text-ink"
              >
                <X className="size-3" aria-hidden />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={onMascotClick}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-label={open ? "Đóng trợ lý Aurora" : "Mở trợ lý Aurora"}
          aria-expanded={open}
          title="Bấm để hỏi, giữ và kéo để di chuyển"
          data-chat-mascot
          className="mascot-3d group relative size-16 shrink-0 touch-none select-none rounded-full border-2 border-white bg-white ring-1 ring-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:size-[4.5rem]"
        >
          <Image
            src="/images/mascot-avatar.jpg"
            alt=""
            width={144}
            height={144}
            draggable={false}
            className="pointer-events-none size-full rounded-full object-cover"
          />
          <span className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-mint/0 transition group-hover:ring-mint/70" />
          <span className="mascot-floor" aria-hidden />
          {!open && (
            <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-brand text-white shadow">
              <Sparkles className="size-3" aria-hidden />
            </span>
          )}
        </button>
      </div>

      {/* Khung chat */}
      <AnimatePresence>
        {open && (
          <motion.aside
            role="dialog"
            aria-label="Trợ lý Aurora"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }}
            data-chat-widget
            className="fixed inset-x-3 bottom-24 top-16 z-50 flex flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl sm:inset-x-auto sm:top-auto sm:w-96"
            style={wide ? { right: panelOffset.right, bottom: panelOffset.bottom, height: panelHeight } : undefined}
          >
            <header className="flex items-center gap-3 border-b border-line bg-brand px-4 py-3 text-white">
              <Image
                src="/images/mascot-avatar.jpg"
                alt=""
                width={80}
                height={80}
                className="size-10 rounded-full object-cover ring-2 ring-white/70"
              />
              <div className="min-w-0 flex-1">
                <p className="font-display text-base leading-tight">Trợ lý Aurora</p>
                <p className="truncate text-xs text-white/70">Hỏi gì về Aurora cũng được</p>
              </div>
              <button
                type="button"
                onClick={startOver}
                aria-label="Bắt đầu cuộc trò chuyện mới"
                title="Bắt đầu cuộc trò chuyện mới"
                className="rounded-lg p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                <RotateCcw className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng trợ lý"
                className="rounded-lg p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                <X className="size-4" aria-hidden />
              </button>
            </header>

            <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {messages.length === 0 ? (
                <div className="flex flex-col items-center px-2 py-4 text-center">
                  <Image
                    src="/images/mascot-hero.jpg"
                    alt="Linh vật Aurora đang chơi đàn"
                    width={256}
                    height={256}
                    className="size-28 rounded-2xl object-cover shadow-md"
                  />
                  <p className="mt-3 font-display text-lg text-ink">Chào bạn</p>
                  <p className="mt-1 text-sm text-ink-muted">
                    Mình trả lời về cách dùng Aurora và cách tập đàn. Bạn thử một câu bên dưới nhé.
                  </p>
                </div>
              ) : (
                messages.map((m) =>
                  m.role === "user" ? (
                    <p
                      key={m.id}
                      className="ml-auto max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-sm bg-brand px-3.5 py-2 text-sm text-white"
                    >
                      {m.text}
                    </p>
                  ) : (
                    <div
                      key={m.id}
                      className={`max-w-[92%] whitespace-pre-line rounded-2xl rounded-bl-sm px-3.5 py-2 text-sm leading-relaxed ${
                        m.error ? "border border-rose-300 bg-rose-50 text-rose-800" : "bg-surface-2 text-ink"
                      }`}
                    >
                      {m.text ? renderAnswer(m.text) : null}
                      {m.streaming && <TypingDots empty={!m.text} />}
                    </div>
                  ),
                )
              )}
            </div>

            {!busy && status.remaining > 0 && (
              <div className="flex flex-wrap gap-1.5 px-4 pb-2">
                {suggestionsFor(pathname)
                  .slice(0, messages.length === 0 ? 3 : 2)
                  .map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void send(q)}
                      className="rounded-full border border-line bg-white px-3 py-1.5 text-xs text-ink transition hover:border-brand/50 hover:bg-brand-soft"
                    >
                      {q}
                    </button>
                  ))}
              </div>
            )}

            {status.remaining <= 0 ? (
              <div className="border-t border-line bg-white px-4 py-3 text-sm text-ink">
                <p className="leading-snug">
                  {status.limitMessage ??
                    (status.signedIn ? "Bạn đã dùng hết lượt hỏi trợ lý." : "Đăng nhập để hỏi trợ lý.")}
                </p>
                {status.kind !== "education" && (
                  <Link
                    href={status.signedIn ? "/pricing" : `/login?next=${encodeURIComponent(pathname)}`}
                    onClick={() => setOpen(false)}
                    className="btn-pill btn-mint mt-2.5 text-xs"
                  >
                    {status.signedIn ? "Xem gói Premium" : "Đăng nhập"}
                  </Link>
                )}
              </div>
            ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send(input);
              }}
              className="border-t border-line bg-white px-3 py-3"
            >
              <div className="flex items-end gap-2">
                <label className="sr-only" htmlFor="chat-input">
                  Câu hỏi cho trợ lý
                </label>
                <textarea
                  id="chat-input"
                  ref={inputRef}
                  rows={1}
                  value={input}
                  maxLength={1000}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send(input);
                    }
                  }}
                  placeholder="Nhập câu hỏi..."
                  className="max-h-28 min-h-10 flex-1 resize-none rounded-full border border-line bg-surface-2 px-3 py-2 text-sm text-ink outline-none transition focus:border-brand/60"
                />
                <button
                  type="submit"
                  disabled={busy || !input.trim()}
                  aria-label="Gửi câu hỏi"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-mint text-brand transition hover:bg-mint-hover disabled:opacity-40"
                >
                  <ArrowUp className="size-4" aria-hidden />
                </button>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-ink-muted">
                Câu trả lời do AI tạo, có thể sai. {remainingLabel(status)}
              </p>
            </form>
            )}
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}

/** Ba chấm nhấp nháy trong lúc chờ chữ đầu tiên. */
function TypingDots({ empty }: { empty: boolean }) {
  return (
    <span className={empty ? "inline-flex gap-1 py-1" : "ml-1 inline-flex gap-1 align-middle"} aria-label="Đang trả lời">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="size-1.5 animate-pulse rounded-full bg-ink-muted"
          style={{ animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </span>
  );
}

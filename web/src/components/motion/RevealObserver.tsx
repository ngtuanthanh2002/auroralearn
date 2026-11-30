"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Hiệu ứng xuất hiện khi cuộn tới, theo đúng trang mẫu MelodyMentor khách gửi. Đo trên demo gốc
 * https://preview.creativemox.com/melodymentor/ ngày 2026-10-25 (Elementor + Animate.css):
 * - Kiểu: fadeInUp, fadeInLeft, fadeInRight, zoomIn (đi vào từ khoảng cách 100% kích thước phần tử).
 * - Thời lượng 1,25 s, đường cong `ease`; độ trễ lệch nhau 200 / 300 / 350 / 375 ms.
 * - Số liệu chạy từ 0 lên trong 2 s (widget counter, jquery-numerator).
 *
 * Cách dùng ở component máy chủ: gắn `data-reveal="fade-up|fade-left|fade-right|zoom-in"` và tùy chọn
 * `data-reveal-delay="200"` (giá trị có trong globals.css). Số chạy: `<span data-count-to="5">5</span>`.
 * Không cần bọc bằng component client: một observer cho cả trang, quét lại khi DOM đổi (trang tải dữ liệu sau).
 *
 * Ẩn ban đầu chỉ xảy ra khi `<html data-motion="on">` (script trong layout đặt trước khi vẽ): người dùng bật
 * "giảm chuyển động" hoặc JavaScript lỗi thì nội dung vẫn hiện đầy đủ, không bao giờ kẹt ở trạng thái ẩn.
 */
const COUNT_MS = 2000;

function countUp(el: HTMLElement) {
  const to = Number(el.dataset.countTo);
  if (!Number.isFinite(to)) return;
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / COUNT_MS);
    // ease-out để số chậm lại khi gần đích, giống numerator của mẫu
    el.textContent = String(Math.round(to * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  el.textContent = "0";
  requestAnimationFrame(step);
}

export function RevealObserver() {
  const pathname = usePathname();

  useEffect(() => {
    if (document.documentElement.dataset.motion !== "on" || !("IntersectionObserver" in window)) return;

    const pending = new Set<HTMLElement>();
    const show = (el: HTMLElement) => {
      pending.delete(el);
      io.unobserve(el);
      if (el.hasAttribute("data-reveal")) el.setAttribute("data-revealed", "");
      if (el.dataset.countTo !== undefined && !el.hasAttribute("data-counted")) {
        el.setAttribute("data-counted", "");
        countUp(el);
      }
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) show(entry.target as HTMLElement);
      },
      // Bắt đầu khi phần tử đã vào khung nhìn một đoạn, như Elementor (không chạy khi chỉ vừa chạm mép dưới).
      { rootMargin: "0px 0px -8% 0px" },
    );

    const scan = () => {
      document
        .querySelectorAll<HTMLElement>("[data-reveal]:not([data-revealed]), [data-count-to]:not([data-counted])")
        .forEach((el) => {
          if (pending.has(el)) return;
          pending.add(el);
          io.observe(el);
        });
    };
    scan();

    // Cuộn rất nhanh (phím End, vuốt mạnh, nhảy tới mục): khối nhỏ có thể đi thẳng từ dưới khung nhìn lên trên mà
    // không khung hình nào chạm vùng nhìn, IntersectionObserver không báo và khối ẩn mãi (đo được trên trang chủ
    // 2026-10-25, mẫu Elementor cũng bị). Khối đã nằm hẳn phía trên khung nhìn thì cho hiện luôn.
    let scrollRaf = 0;
    const onScroll = () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        for (const el of pending) if (el.getBoundingClientRect().bottom < 0) show(el);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    // Trang tải dữ liệu rồi mới vẽ (bảng giá, thư viện): quét lại, gộp mọi thay đổi trong một khung hình.
    let raf = 0;
    const mo = new MutationObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        scan();
      });
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      io.disconnect();
      mo.disconnect();
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
    };
  }, [pathname]);

  return null;
}

"use client";

import { motion, useInView, useMotionValue, useReducedMotion, useSpring, type HTMLMotionProps } from "motion/react";
import { useRef, type ReactNode } from "react";
import { cn } from "./cn";

export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

/** Hiện dần khi cuộn tới. */
export function Reveal({
  children,
  delay = 0,
  y = 28,
  className,
  ...rest
}: { children: ReactNode; delay?: number; y?: number; className?: string } & Omit<HTMLMotionProps<"div">, "children">) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.8, delay, ease: EASE_OUT_EXPO }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** Chữ trượt lên từng từ (mask), kiểu Framer. */
export function SplitWords({
  text,
  className,
  wordClassName,
  delay = 0,
  stagger = 0.06,
  inView = false,
}: {
  text: string;
  className?: string;
  wordClassName?: string;
  delay?: number;
  stagger?: number;
  inView?: boolean;
}) {
  const reduce = useReducedMotion();
  const words = text.normalize("NFC").split(" ");
  // Quan sát cả cụm chữ: từng chữ lúc đầu bị che trong khung overflow-hidden nên
  // IntersectionObserver có thể coi là "không thấy" và chữ không bao giờ hiện (lỗi trên mobile).
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -40px 0px" });
  const show = !inView || seen;
  return (
    <span ref={ref} className={className}>
      {words.map((w, i) => (
        <span key={i} className="-mb-[0.14em] -mt-[0.28em] inline-block overflow-hidden pb-[0.14em] pt-[0.28em] align-bottom">
          <motion.span
            className={cn("inline-block", wordClassName)}
            initial={reduce ? false : { y: "110%", rotate: 4 }}
            animate={show ? { y: "0%", rotate: 0 } : { y: "110%", rotate: 4 }}
            transition={{ duration: 0.9, delay: delay + i * stagger, ease: EASE_OUT_EXPO }}
          >
            {w}
          </motion.span>
          {i < words.length - 1 && " "}
        </span>
      ))}
    </span>
  );
}

/** Băng chữ chạy vô tận. */
export function Marquee({
  items,
  className,
  itemClassName,
  reverse = false,
  separator = "✦",
}: {
  items: string[];
  className?: string;
  itemClassName?: string;
  reverse?: boolean;
  separator?: ReactNode;
}) {
  const row = (
    <div className="flex shrink-0 items-center" aria-hidden>
      {items.map((t, i) => (
        <span key={i} className={cn("flex items-center whitespace-nowrap", itemClassName)}>
          {t}
          <span className="mx-6 opacity-60">{separator}</span>
        </span>
      ))}
    </div>
  );
  return (
    // overflow-hidden cắt cả chiều dọc: dấu chồng của chữ hoa tiếng Việt (Ỗ, Ẫ, Ễ) cao hơn dòng chữ nên bị mất
    // dấu ngã, "MỖI" thành "MÔI". py-2 nới vùng cắt, -my-2 trả lại đúng chiều cao cũ nên bố cục không đổi.
    <div className={cn("-my-2 flex overflow-hidden py-2", className)}>
      <div className={cn("flex w-max will-change-transform", reverse ? "animate-marquee-reverse" : "animate-marquee")}>
        {row}
        {row}
      </div>
      {/* Bỏ câu trùng: dải chữ có thể lặp một câu nhiều lần cho đủ dài, trình đọc màn hình chỉ cần đọc một lần. */}
      <span className="sr-only">{[...new Set(items)].join(", ")}</span>
    </div>
  );
}

/** Nút "nam châm": nhích theo con trỏ. */
export function Magnetic({ children, strength = 0.35, className }: { children: ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 260, damping: 18, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 260, damping: 18, mass: 0.4 });
  return (
    <motion.div
      ref={ref}
      className={cn("inline-flex", className)}
      style={{ x: sx, y: sy }}
      onPointerMove={(e) => {
        if (reduce || e.pointerType !== "mouse" || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        x.set((e.clientX - (r.left + r.width / 2)) * strength);
        y.set((e.clientY - (r.top + r.height / 2)) * strength);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}

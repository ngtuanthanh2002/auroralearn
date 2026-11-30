import type { ReactNode } from "react";

/**
 * Tiêu đề khối theo phong cách GenZ: kicker có chấm, tiêu đề chữ đậm + phần nhấn in nghiêng chuyển sắc.
 * Dùng được ở component máy chủ (không hook). `dark` cho nền navy.
 */
export function SectionTitle({
  kicker,
  title,
  accent,
  after,
  sub,
  dark = false,
  align = "center",
  flame = false,
}: {
  kicker: string;
  title: ReactNode;
  /** Phần in nghiêng chuyển sắc đặt sau `title`. */
  accent?: ReactNode;
  /** Chữ thường đặt sau phần nhấn (nếu câu còn tiếp). */
  after?: ReactNode;
  sub?: ReactNode;
  dark?: boolean;
  align?: "center" | "left";
  /** Kicker + từ nhấn màu cam thay vì mint. */
  flame?: boolean;
}) {
  const center = align === "center";
  return (
    <div className={center ? "mx-auto max-w-3xl text-center" : "max-w-3xl"}>
      <p className={`kicker ${dark ? "kicker-on-dark" : ""} ${flame ? "kicker-flame" : ""}`} data-reveal="fade-up">
        {kicker}
      </p>
      <h2
        data-reveal="fade-up"
        data-reveal-delay="100"
        className={`mt-5 font-display text-[2rem] font-extrabold leading-[1.1] tracking-[-0.025em] md:text-5xl ${dark ? "text-white" : "text-ink"}`}
      >
        {title}
        {accent && (
          <>
            {" "}
            <span className={`${flame ? "text-flame" : dark ? "text-aurora" : "text-aurora-ink"} pr-[0.06em] font-serif font-semibold italic`}>{accent}</span>
          </>
        )}
        {after && <> {after}</>}
      </h2>
      {sub && (
        <p
          data-reveal="fade-up"
          data-reveal-delay="200"
          className={`mt-5 text-[15px] leading-[1.8] md:text-base ${dark ? "text-white/70" : "text-ink-muted"} ${center ? "mx-auto max-w-2xl" : "max-w-2xl"}`}
        >
          {sub}
        </p>
      )}
    </div>
  );
}

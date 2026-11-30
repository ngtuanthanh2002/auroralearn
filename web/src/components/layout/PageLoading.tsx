import type { ReactNode } from "react";
import { PageHero, PAGE_WIDTH } from "./PageHero";

/**
 * Khung chờ của trang công cụ: dải tiêu đề THẬT (cùng chữ, cùng chiều cao với trang khi đã tải xong) + vài thẻ xám
 * theo bố cục thẻ của trang. Dùng làm `loading` của `next/dynamic` và lúc trang chờ dữ liệu đầu tiên.
 */
export function PageLoading({
  title,
  subtitle,
  kicker,
  accent,
  width = "7xl",
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  kicker?: string;
  accent?: string;
  width?: keyof typeof PAGE_WIDTH;
}) {
  return (
    <>
      <PageHero title={title} subtitle={subtitle} kicker={kicker} accent={accent} width={width} />
      <div className={`mx-auto flex w-full ${PAGE_WIDTH[width]} flex-col gap-6 px-5 py-10`} role="status" aria-label="Đang tải">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-[22px] bg-surface-2" />
          ))}
        </div>
        <div className="card h-64 animate-pulse" />
        <div className="card h-40 animate-pulse" />
      </div>
    </>
  );
}

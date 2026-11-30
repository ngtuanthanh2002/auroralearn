"use client";

/** Số dòng mỗi trang của mọi bảng trong trang quản trị. */
export const PAGE_SIZE = 25;

/** Thanh phân trang dùng chung cho mọi bảng trong trang quản trị. */
export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages <= 1) return null;
  const from = page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-ink-muted">
      <button
        type="button"
        onClick={() => onPage(Math.max(0, page - 1))}
        disabled={page === 0}
        className="rounded-full border border-line px-3 py-1.5 text-ink disabled:opacity-50"
      >
        Trang trước
      </button>
      <span>
        {from}-{to} trong {total} (trang {page + 1}/{pages})
      </span>
      <button
        type="button"
        onClick={() => onPage(Math.min(pages - 1, page + 1))}
        disabled={page + 1 >= pages}
        className="rounded-full border border-line px-3 py-1.5 text-ink disabled:opacity-50"
      >
        Trang sau
      </button>
    </div>
  );
}

import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-5 py-24 text-center">
      <h1 className="font-display text-3xl font-medium tracking-tight text-ink">Không tìm thấy trang</h1>
      <p className="mt-2 text-sm text-ink-muted">Đường dẫn này không tồn tại hoặc bài hát đã bị xóa.</p>
      <div className="mt-6 flex gap-3">
        <Link href="/library" className="rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover">
          Thư viện bài
        </Link>
        <Link href="/" className="rounded-full border border-line px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-2">
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}

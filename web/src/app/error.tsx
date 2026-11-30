"use client";

import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

/** Lỗi render ngoài các khối try/catch: hiện màn hình gọn thay vì trang lỗi mặc định của Next. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-5 py-24 text-center">
      <h1 className="font-display text-3xl font-medium tracking-tight text-ink">Có lỗi xảy ra</h1>
      <p className="mt-2 text-sm text-ink-muted">Trang này gặp sự cố. Thử lại giúp em, nếu vẫn lỗi thì quay về trang chủ.</p>
      <p className="mt-2 max-w-full truncate text-xs text-ink-muted">{error.message}</p>
      <div className="mt-6 flex gap-3">
        <button onClick={reset} className="rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover">
          <RotateCcw className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
          Thử lại
        </button>
        <Link href="/" className="rounded-full border border-line px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-2">
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}

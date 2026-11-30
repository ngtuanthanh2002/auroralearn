"use client";

import { Loader2 } from "lucide-react";
import dynamic from "next/dynamic";

/** Cùng hình dạng với màn hình chờ trong LearnClient: có chữ để mạng chậm không giống trang lỗi. */
function Loading() {
  return (
    <div className="mx-auto flex h-[70vh] w-full max-w-7xl flex-col items-center justify-center gap-3 rounded-3xl bg-surface-2 px-6 text-center">
      <Loader2 className="size-7 animate-spin text-brand" aria-hidden />
      <p className="text-sm font-semibold text-ink" role="status">
        Đang mở phòng tập...
      </p>
    </div>
  );
}

const LearnClient = dynamic(() => import("./LearnClient"), { ssr: false, loading: Loading });

export function LearnLoader({ songId }: { songId: string }) {
  return <LearnClient songId={songId} />;
}

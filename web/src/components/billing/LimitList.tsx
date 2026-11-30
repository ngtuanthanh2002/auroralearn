import { Info } from "lucide-react";

/** Khối "Giới hạn" của một gói (danh sách máy chủ trả về), dùng ở bảng giá và trang Dành cho trung tâm. */
export function LimitList({ limits, dark = false, fill = false }: { limits?: string[]; dark?: boolean; fill?: boolean }) {
  if (!limits || limits.length === 0) return null;
  return (
    <div
      className={`${fill ? "flex-1" : "mt-4"} rounded-2xl px-4 py-3 text-left text-sm ${dark ? "bg-white/10 text-white/90" : "bg-surface-2 text-ink"}`}
    >
      <p
        className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] ${dark ? "text-mint" : "text-mint-ink"}`}
      >
        <Info className="size-3.5" aria-hidden />
        Giới hạn
      </p>
      <ul className="mt-1.5 list-disc space-y-1 pl-4">
        {limits.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

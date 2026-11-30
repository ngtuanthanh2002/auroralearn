import { CalendarClock, CircleCheck, CircleMinus, LoaderCircle, Music } from "lucide-react";
import { formatDong, type Plan } from "@/lib/api/billing";

/**
 * Khối gói Pay-per-song ở bảng giá (user 2026-11-23: "thiết kế lại cho đẹp"). Cùng bố cục với khối Education
 * (`EducationPlan.tsx`) nhưng nền sáng: bên trái mô tả, quyền lợi và giới hạn dạng ô bằng nhau; bên phải thẻ giá có
 * nút mua. Giới hạn bắt đầu bằng "Không" hoặc "Hết hạn" vẽ dấu trừ để không đọc nhầm thành quyền lợi.
 */
export function SongPackPlan({
  plan,
  busy,
  onBuy,
}: {
  plan: Plan;
  /** Mã gói đang tạo đơn (hiện vòng quay trên nút của gói đó). */
  busy: string | null;
  onBuy: (plan: Plan) => void;
}) {
  const features = plan.features ?? [];
  const limits = plan.limits ?? [];
  return (
    <section data-testid="song-pack-plan" aria-labelledby="goi-pay-per-song" className="card overflow-hidden p-0">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="p-6 md:p-8">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-mint-ink">
            <Music className="size-4" aria-hidden />
            Luyện ngắn hạn hai bài
          </p>
          <h2 id="goi-pay-per-song" className="mt-2 font-display text-3xl text-ink">
            {plan.name}
          </h2>
          {plan.description && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">{plan.description}</p>}

          {features.length > 0 && (
            <>
              <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">Bạn được</p>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {features.map((f) => (
                  <li key={f} className="flex items-start gap-3 rounded-xl bg-mint-soft/50 px-4 py-3 text-sm leading-snug text-ink ring-1 ring-mint/25">
                    <CircleCheck className="mt-0.5 size-4.5 shrink-0 text-mint-ink" aria-hidden />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {limits.length > 0 && (
            <>
              <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">Giới hạn</p>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="song-pack-limits">
                {limits.map((l) => {
                  const negative = /^(không|hết hạn)\b/i.test(l.trim());
                  const Icon = negative ? CircleMinus : CircleCheck;
                  return (
                    <li key={l} className="flex items-start gap-3 rounded-xl bg-surface-2 px-4 py-3 text-sm leading-snug text-ink ring-1 ring-line">
                      <Icon className={`mt-0.5 size-4.5 shrink-0 ${negative ? "text-ink-muted" : "text-mint-ink"}`} aria-hidden />
                      <span>{l}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        <div className="flex flex-col border-t border-line bg-surface-2/60 p-6 md:p-8 lg:border-l lg:border-t-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">Chi phí</p>
          <p className="mt-2 font-display text-4xl text-ink">{formatDong(plan.price)}</p>
          <p className="mt-1 text-sm text-ink-muted">trả một lần cho 2 bài hát</p>
          <ul className="mt-6 space-y-3 border-t border-line pt-6 text-sm text-ink-muted">
            <li className="flex items-start gap-2.5">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-mint-ink" aria-hidden />
              Dùng trong 1 tháng kể từ lúc mua; mua thêm lần nữa là thêm 2 bài
            </li>
            <li className="flex items-start gap-2.5">
              <Music className="mt-0.5 size-4 shrink-0 text-mint-ink" aria-hidden />
              Hợp khi bạn chỉ cần luyện một vài bài, chưa cần Premium
            </li>
          </ul>
          <div className="mt-auto pt-6">
            {plan.purchasable ? (
              <button
                type="button"
                onClick={() => onBuy(plan)}
                disabled={busy !== null}
                className="btn-pill btn-mint w-full justify-center disabled:opacity-60"
              >
                {busy === plan.code ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
                Mua Pay-per-song
              </button>
            ) : (
              <span className="block rounded-full border border-line px-4 py-2.5 text-center text-sm text-ink-muted">Sắp mở thanh toán</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

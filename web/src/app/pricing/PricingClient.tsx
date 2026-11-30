"use client";

import { Check, Info, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/api/auth";
import {
  createCheckout,
  formatDate,
  formatDong,
  getBillingMe,
  listPlans,
  TIER_LABEL,
  UNLIMITED,
  UPLOAD_SOURCE_LABEL,
  type BillingMe,
  type Plan,
} from "@/lib/api/billing";
import { ApiError } from "@/lib/api/client";
import { EducationPlan } from "@/components/billing/EducationPlan";
import { SongPackPlan } from "@/components/billing/SongPackPlan";
import { PageHero } from "@/components/layout/PageHero";
import { CONTACT } from "@/lib/siteContact";

/** Giá mỗi tháng khi trả trước, để người dùng so sánh các gói. */
function perMonth(plan: Plan): string | null {
  if (plan.months <= 1 || plan.price <= 0) return null;
  return `${formatDong(Math.round(plan.price / plan.months))} mỗi tháng`;
}

export default function PricingClient() {
  const router = useRouter();
  const { user } = useAuth();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [me, setMe] = useState<BillingMe | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);

  useEffect(() => {
    listPlans()
      .then(setPlans)
      .catch((e: unknown) => {
        setPlans([]);
        setLoadError(e instanceof ApiError ? e.message : String(e));
      });
  }, []);

  useEffect(() => {
    if (!user) return;
    getBillingMe()
      .then(setMe)
      .catch(() => setMe(null));
  }, [user]);

  async function buy(plan: Plan) {
    setPayError(null);
    if (!user) {
      router.push(`/login?next=${encodeURIComponent("/pricing")}`);
      return;
    }
    setBusy(plan.code);
    try {
      const payment = await createCheckout(plan.code);
      if (payment.checkoutUrl) {
        // Rời khỏi web sang trang thanh toán của PayOS (địa chỉ ngoài, không dùng router của Next).
        // PayOS đưa người dùng về /billing/result khi xong.
        window.location.assign(payment.checkoutUrl);
        return;
      }
      setPayError("Máy chủ không trả về liên kết thanh toán.");
    } catch (e: unknown) {
      setPayError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const paid = (plans ?? []).filter((p) => p.tier === "premium");
  const pack = (plans ?? []).find((p) => p.tier === "song_pack");
  // Server đánh dấu mọi gói không mua được khi chưa cấu hình PayOS.
  const paidOff = paid.length > 0 && paid.every((p) => !p.purchasable);
  const free = (plans ?? []).find((p) => p.code === "free");
  const edu = (plans ?? []).find((p) => p.tier === "education");
  const ent = me?.entitlement;
  // Số hàng dùng chung của các thẻ: mỗi dòng quyền lợi một hàng, mỗi dòng giới hạn một hàng (user 2026-11-23: "ngay
  // hàng thẳng lối"). Thẻ ít dòng hơn để trống các hàng cuối của phần đó.
  const featuresOf = (p: Plan) => (p.features && p.features.length > 0 ? p.features : [p.description]);
  const cardPlans = [...(free ? [free] : []), ...paid];
  const featureRows = Math.max(1, ...cardPlans.map((p) => featuresOf(p).length));
  const limitRows = Math.max(0, ...cardPlans.map((p) => (p.limits ?? []).length));

  return (
    <>
    <PageHero
      title="Chọn gói phù hợp với cách bạn học"
      subtitle="Free để làm quen với bài có sẵn trong thư viện. Premium và Pay-per-song để phân tích bài hát của bạn bằng AI. Mọi con số giới hạn ghi ngay dưới từng gói."
    />
    <div className="mx-auto w-full max-w-7xl px-5 py-10">

      {loadError && (
        <p className="mt-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          Chưa lấy được bảng giá từ máy chủ. ({loadError})
        </p>
      )}
      {payError && (
        <p className="mt-6 rounded-xl border border-red-400/20 bg-rose-50 px-4 py-3 text-sm text-rose-700">{payError}</p>
      )}

      {ent && me && me.usage.uploadSources && <MyUsage me={me} />}

      {plans !== null && paidOff && (
        <p className="mt-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          Cổng thanh toán đang được kết nối nên chưa mua gói trực tiếp trên web được. Trong thời gian này, liên hệ
          {CONTACT.email ? ` ${CONTACT.email}` : null}
          {CONTACT.phone ? ` hoặc ${CONTACT.phone}` : null} để được mở gói thủ công.
        </p>
      )}

      {plans === null ? (
        <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="card h-72 animate-pulse" />
          ))}
        </div>
      ) : (
        // Mỗi card là subgrid dùng chung (nhãn, tên, giá, MỖI dòng tính năng một hàng, nút) nên các phần cùng loại thẳng hàng
        // giữa các card dù tên gói dài ngắn, danh sách nhiều ít khác nhau (khách báo lệch 19.09.26).
        <div className="mt-10 grid gap-x-5 gap-y-8 md:grid-cols-2 lg:grid-cols-4">
          {free && (
            <PlanCard
              delay={200}
              name={free.name}
              price="0 đ"
              sub="Dùng mãi mãi"
              features={featuresOf(free)}
              limits={free.limits}
              featureRows={featureRows}
              limitRows={limitRows}
              action={
                <span className="rounded-full border border-line px-4 py-2.5 text-center text-sm text-ink-muted">
                  {ent && ent.tier === "free" ? "Bạn đang dùng gói này" : "Mặc định khi đăng ký"}
                </span>
              }
            />
          )}

          {paid.map((plan, i) => {
            const highlight = plan.months === 12;
            const monthly = perMonth(plan);
            return (
              <PlanCard
                key={plan.code}
                delay={300 + i * 100}
                highlight={highlight}
                tag={highlight ? "Tiết kiệm nhất" : undefined}
                name={plan.name}
                price={formatDong(plan.price)}
                sub={monthly ? `${monthly}, trả trước ${plan.months} tháng` : "Trả theo từng tháng"}
                features={featuresOf(plan)}
                limits={plan.limits}
                featureRows={featureRows}
                limitRows={limitRows}
                action={
                  plan.purchasable ? (
                    <button
                      type="button"
                      onClick={() => buy(plan)}
                      disabled={busy !== null}
                      className="inline-flex items-center justify-center gap-2 rounded-full border border-transparent bg-mint px-4 py-2.5 text-sm font-bold text-brand transition hover:bg-mint-hover disabled:opacity-60"
                    >
                      {busy === plan.code ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
                      Nâng cấp
                    </button>
                  ) : (
                    // Chưa bật cổng thanh toán: nói thật là sắp mở, không để người dùng bấm rồi gặp lỗi.
                    <span className="rounded-full border border-current/30 px-4 py-2.5 text-center text-sm opacity-80">
                      Sắp mở thanh toán
                    </span>
                  )
                }
              />
            );
          })}
        </div>
      )}

      {pack && (
        <div className="mt-8" data-reveal="fade-up">
          <SongPackPlan plan={pack} busy={busy} onBuy={buy} />
        </div>
      )}

      {edu && (
        <div className="mt-6" data-reveal="fade-up">
          <EducationPlan plan={edu} />
        </div>
      )}

      <section className="mt-8 grid gap-4 text-sm text-ink-muted md:grid-cols-2">
        <div className="card p-5">
          <h3 className="font-display text-base text-ink">Cách thanh toán</h3>
          <p className="mt-2 leading-relaxed">
            Thanh toán qua PayOS bằng chuyển khoản ngân hàng hoặc quét mã QR. Gói được kích hoạt ngay khi PayOS
            báo đã nhận tiền.
          </p>
        </div>
        <div className="card p-5">
          <h3 className="font-display text-base text-ink">Hết hạn thì sao</h3>
          <p className="mt-2 leading-relaxed">
            Hệ thống <strong>không tự động trừ tiền</strong> khi hết hạn: bạn chủ động mua tiếp. Mua gia hạn Premium
            trước ngày hết hạn thì kỳ mới bắt đầu khi kỳ cũ kết thúc, không mất ngày nào. Lượt chưa dùng của mỗi kỳ hết
            hạn cùng kỳ đó, không chuyển sang kỳ sau.
          </p>
        </div>
        <div className="card p-5 md:col-span-2">
          <h3 className="font-display text-base text-ink">Thế nào là một lượt tải bài</h3>
          <p className="mt-2 leading-relaxed">
            Một lần phân tích bài hát bằng AI (file âm thanh hoặc ảnh bản nhạc) xử lý <strong>thành công</strong>. Lần
            bị lỗi kỹ thuật không bị trừ lượt. Nhập file MIDI hoặc MusicXML không cần AI nên không tốn lượt, gói nào
            cũng dùng được. Luyện lại hay giao lại một bài đã xử lý cũng không tốn thêm lượt.
          </p>
        </div>
      </section>
    </div>
    </>
  );
}

/** Gói đang dùng và số lượt còn lại (chỉ hiện khi đã đăng nhập). */
function MyUsage({ me }: { me: BillingMe }) {
  const ent = me.entitlement;
  const u = me.usage;
  // Kỳ Premium đã mua nối đuôi, chưa bắt đầu (máy chủ trả mọi kỳ chưa hết hạn, kỳ đang chạy đã có trong uploadSources).
  const upcoming = (me.periods ?? []).filter((p) => p.kind === "premium" && p.startsAt > new Date().toISOString());
  return (
    <section className="mt-6 rounded-2xl border border-brand/30 bg-brand-soft px-5 py-4 text-sm text-ink">
      <p>
        Gói hiện tại: <strong>{TIER_LABEL[ent.tier]}</strong>
        {ent.org ? ` qua ${ent.org.name}` : null}
        {ent.expiresAt ? `, hiệu lực tới ${formatDate(ent.expiresAt)}` : null}
      </p>
      <ul className="mt-2 space-y-1 text-xs text-ink-muted">
        {u.uploadSources.length === 0 ? (
          <li>Lượt tải bài: gói hiện tại luyện tập với bài có sẵn trong thư viện (nhập MIDI/MusicXML vẫn được).</li>
        ) : (
          u.uploadSources.map((src, i) => (
            <li key={`${src.kind}-${i}`}>
              {UPLOAD_SOURCE_LABEL[src.kind]}:{" "}
              {src.quota === UNLIMITED ? (
                "không giới hạn lượt tải bài"
              ) : (
                <>
                  còn <strong className="text-ink">{src.remaining}</strong>/{src.quota} lượt tải bài
                </>
              )}
              {src.endsAt ? `, hết hạn ${formatDate(src.endsAt)}` : null}
            </li>
          ))
        )}
        <li>
          Trợ lý AI:{" "}
          {u.chat.kind === "education" ? (
            "gói Education không có trợ lý"
          ) : u.chat.kind === "admin" ? (
            "không giới hạn"
          ) : (
            <>
              còn <strong className="text-ink">{u.chat.remaining}</strong>/{u.chat.quota} lượt hỏi
              {u.chat.kind === "trial" ? " dùng thử (không cấp lại)" : " của kỳ Premium"}
            </>
          )}
        </li>
        {upcoming.map((p) => (
          <li key={p.id}>
            Kỳ Premium đã mua tiếp: bắt đầu {formatDate(p.startsAt)}, {p.uploadQuota} lượt tải bài và {p.chatQuota}{" "}
            lượt hỏi.
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlanCard({
  name,
  price,
  sub,
  features,
  limits,
  featureRows,
  limitRows,
  action,
  tag,
  highlight = false,
  delay = 200,
}: {
  name: string;
  price: string;
  sub: string;
  features: string[];
  limits?: string[];
  /** Số hàng quyền lợi dùng chung (dài nhất trong các thẻ). */
  featureRows: number;
  /** Số hàng giới hạn dùng chung (dài nhất trong các thẻ). */
  limitRows: number;
  action: React.ReactNode;
  tag?: string;
  highlight?: boolean;
  /** Độ trễ hiệu ứng xuất hiện (ms), các thẻ hiện lần lượt như mẫu. */
  delay?: number;
}) {
  // Subgrid dùng chung giữa các thẻ: nhãn, tên, giá, MỖI dòng quyền lợi một hàng, tiêu đề "Giới hạn", MỖI dòng giới hạn
  // một hàng, nút. Trước 2026-11-23 cả danh sách là một hàng nên dòng thứ 3 của thẻ Free (sau một dòng xuống 2 dòng chữ)
  // lệch với dòng thứ 3 của thẻ Premium (user: "ngay hàng thẳng lối giúp").
  const lim = limits ?? [];
  const limitSpan = limitRows > 0 ? limitRows + 1 : 0;
  const span = 3 + featureRows + limitSpan + 1;
  const muted = highlight ? "text-white/85" : "text-ink-muted";
  return (
    <article
      data-reveal="fade-up"
      data-reveal-delay={String(delay)}
      data-testid="plan-card"
      style={{ gridRow: `span ${span}` }}
      className={`lift card relative grid grid-rows-subgrid gap-y-0 p-6 text-center ${
        highlight ? "bg-brand text-white shadow-[0_18px_40px_-16px_rgba(14,24,111,0.6)] ring-2 ring-mint/60" : ""
      }`}
    >
      {/* Hàng 1: nhãn pill đè lên cạnh trên (card không có nhãn vẫn giữ chỗ nhờ subgrid) */}
      <div className="min-h-2">
        {tag && (
          <span className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-mint px-4 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-brand">
            {tag}
          </span>
        )}
      </div>
      <h2 className={`mt-2 text-[13px] font-bold uppercase tracking-[0.16em] ${highlight ? "text-mint" : "text-mint-ink"}`}>
        {name}
      </h2>
      <div className={`mt-3 mb-5 border-b pb-5 ${highlight ? "border-white/15" : "border-line"}`}>
        <p className="font-display text-4xl">{price}</p>
        <p className={`mt-1 text-xs ${highlight ? "text-white/70" : "text-ink-muted"}`}>{sub}</p>
      </div>
      {Array.from({ length: featureRows }, (_, i) => {
        const f = features[i];
        return f ? (
          <div key={i} data-row={`feature-${i}`} className={`flex gap-2.5 pb-2.5 text-left text-sm ${muted}`}>
            <span
              className={`mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full ${highlight ? "bg-mint text-brand" : "bg-mint-soft text-mint-ink"}`}
            >
              <Check className="size-2.5" aria-hidden strokeWidth={3} />
            </span>
            <span>{f}</span>
          </div>
        ) : (
          <div key={i} aria-hidden />
        );
      })}
      {/* Khối giới hạn: một subgrid lồng chiếm (1 + limitRows) hàng, nền chung, mỗi dòng giới hạn một hàng. */}
      {limitSpan > 0 && (
        <div
          style={{ gridRow: `span ${limitSpan}` }}
          className={`mt-3 grid grid-rows-subgrid gap-y-0 rounded-2xl px-4 pb-2 pt-3 text-left text-sm ${
            highlight ? "bg-white/10 text-white/90" : "bg-surface-2 text-ink"
          }`}
        >
          <p
            className={`flex items-center gap-1.5 pb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] ${highlight ? "text-mint" : "text-mint-ink"}`}
          >
            <Info className="size-3.5" aria-hidden />
            Giới hạn
          </p>
          {Array.from({ length: limitRows }, (_, i) => {
            const l = lim[i];
            return l ? (
              <p key={i} data-row={`limit-${i}`} className="flex gap-2 pb-1.5">
                <span aria-hidden className={`mt-2 size-1 shrink-0 rounded-full ${highlight ? "bg-white/80" : "bg-ink"}`} />
                <span>{l}</span>
              </p>
            ) : (
              <span key={i} aria-hidden />
            );
          })}
        </div>
      )}
      <div className="mt-6 flex flex-col self-end">{action}</div>
    </article>
  );
}

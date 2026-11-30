import { ArrowRight, CalendarRange, CircleCheck, CircleMinus, GraduationCap, Mail, Phone } from "lucide-react";
import Link from "next/link";
import { formatDong, type Plan } from "@/lib/api/billing";
import { CONTACT, educationMailto, telHref } from "@/lib/siteContact";

/**
 * Khối gói Education, dùng chung ở trang Dành cho trung tâm và Bảng giá (user 2026-11-23: "thiết kế lại cho đẹp").
 *
 * Hai cột: bên trái mô tả + các giới hạn dạng ô bằng nhau (lưới 2 cột, mỗi ô cùng chiều cao trong một hàng); bên phải
 * là thẻ giá có nút liên hệ ký hợp đồng. Giá và giới hạn lấy từ máy chủ (`/billing/plans`), không viết cứng.
 * Giới hạn bắt đầu bằng "Không" (ví dụ "Không có trợ lý AI") vẽ biểu tượng dấu trừ thay vì dấu tích, để không đọc
 * nhầm thành quyền lợi.
 */
export function EducationPlan({ plan, showPricingLink = false, id }: { plan: Plan; showPricingLink?: boolean; id?: string }) {
  const limits = plan.limits ?? [];
  return (
    <section
      id={id}
      data-testid="education-plan"
      aria-labelledby="goi-education"
      className="overflow-hidden rounded-2xl bg-stage text-on-stage shadow-[0_24px_60px_-30px_rgba(14,24,111,0.8)]"
    >
      <div className="grid lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="p-6 md:p-8">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-mint">
            <GraduationCap className="size-4" aria-hidden />
            Dành cho trung tâm âm nhạc
          </p>
          <h2 id="goi-education" className="mt-2 font-display text-3xl text-on-stage">
            Gói {plan.name}
          </h2>
          {plan.description && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-on-stage-muted">{plan.description}</p>}
          {limits.length > 0 && (
            <>
              <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.14em] text-on-stage-muted">Gói gồm</p>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="education-limits">
                {limits.map((l) => {
                  const negative = /^không\b/i.test(l.trim());
                  const Icon = negative ? CircleMinus : CircleCheck;
                  return (
                    <li key={l} className="flex items-start gap-3 rounded-xl bg-white/5 px-4 py-3.5 text-sm leading-snug ring-1 ring-white/10">
                      <Icon className={`mt-0.5 size-4.5 shrink-0 ${negative ? "text-on-stage-muted" : "text-mint"}`} aria-hidden />
                      <span className={negative ? "text-on-stage-muted" : "text-white/90"}>{l}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        <div className="flex flex-col border-t border-white/10 bg-white/[0.04] p-6 md:p-8 lg:border-l lg:border-t-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-on-stage-muted">Chi phí</p>
          <p className="mt-2 font-display text-4xl text-white">{formatDong(plan.price)}</p>
          <p className="mt-1 text-sm text-on-stage-muted">mỗi tháng cho một trung tâm</p>
          <ul className="mt-6 space-y-3 border-t border-white/10 pt-6 text-sm text-on-stage-muted">
            <li className="flex items-start gap-2.5">
              <CalendarRange className="mt-0.5 size-4 shrink-0 text-mint" aria-hidden />
              Ký hợp đồng, Aurora mở tài khoản trung tâm theo thời hạn hợp đồng
            </li>
            <li className="flex items-start gap-2.5">
              <GraduationCap className="mt-0.5 size-4 shrink-0 text-mint" aria-hidden />
              Thành viên vẫn dùng được gói Premium cá nhân nếu đã mua
            </li>
          </ul>
          <div className="mt-auto pt-6">
            {CONTACT.email && (
              <a href={educationMailto(CONTACT.email)} className="btn-pill btn-mint w-full justify-center">
                <Mail className="size-4" aria-hidden />
                Liên hệ ký hợp đồng
                <ArrowRight className="size-4" aria-hidden />
              </a>
            )}
            {CONTACT.phone && (
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-on-stage-muted">
                <Phone className="size-3.5" aria-hidden />
                <a href={telHref(CONTACT.phone)} className="font-semibold text-on-stage underline">
                  {CONTACT.phone}
                </a>
                {CONTACT.hours ? ` (${CONTACT.hours})` : null}
              </p>
            )}
          </div>
        </div>
      </div>
      <p className="border-t border-white/10 px-6 py-4 text-xs text-on-stage-muted md:px-8">
        Gói này không mua trực tiếp trên web.{" "}
        {showPricingLink ? (
          <>
            Khách lẻ xem gói Free, Premium và Pay-per-song ở{" "}
            <Link href="/pricing" className="underline">
              Bảng giá
            </Link>
            .
          </>
        ) : (
          <>
            Cách vận hành lớp học xem ở trang{" "}
            <Link href="/trung-tam" className="underline">
              Dành cho trung tâm
            </Link>
            .
          </>
        )}
      </p>
    </section>
  );
}

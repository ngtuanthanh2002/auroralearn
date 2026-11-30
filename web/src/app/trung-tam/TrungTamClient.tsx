"use client";

import { ArrowRight, BookOpenCheck, ClipboardList, GraduationCap, KeyRound, LineChart, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EducationPlan } from "@/components/billing/EducationPlan";
import { PageHero } from "@/components/layout/PageHero";
import { listPlans, type Plan } from "@/lib/api/billing";
import { PAGE_HERO } from "@/lib/pageHeroes";

/**
 * Trang "Dành cho trung tâm" (khách 2026-11-22: "mục Lớp học nên để 1 góc kiểu tách biệt để phân biệt giữa khách lẻ
 * với khách doanh nghiệp"). Gom mọi thứ của khách doanh nghiệp vào một chỗ: cách vận hành lớp học, gói Education (giá
 * và giới hạn lấy từ máy chủ, cùng nguồn với bảng giá), và hai lối vào: học sinh vào lớp bằng mã, giáo viên quản lý lớp.
 *
 * Căn hàng (user 2026-11-23: "element giữa các card luôn phải thẳng hàng"): thẻ 4 bước và 2 thẻ lối vào đều là
 * `grid-rows-subgrid`, nên biểu tượng, nhãn bước, tiêu đề, nội dung, liên kết của mọi thẻ nằm trên cùng một hàng dù
 * tiêu đề hay mô tả dài ngắn khác nhau.
 */
const STEPS: { icon: typeof Users; title: string; body: string }[] = [
  {
    icon: KeyRound,
    title: "Aurora mở tài khoản trung tâm",
    body: "Sau khi ký hợp đồng, Aurora tạo trung tâm theo thời hạn hợp đồng và thêm người quản trị trung tâm. Quản trị trung tâm tự thêm giáo viên và học sinh bằng email.",
  },
  {
    icon: ClipboardList,
    title: "Giáo viên tạo lớp và giao bài",
    body: "Mỗi lớp có một mã 6 ký tự để đọc qua điện thoại. Giáo viên giao bài từ thư viện (kể cả bài riêng của mình) kèm độ khó, tay cần tập, tốc độ và điểm tối thiểu.",
  },
  {
    icon: BookOpenCheck,
    title: "Học sinh luyện tại nhà, máy chấm",
    body: "Học sinh nhập mã lớp, tập bài được giao ở chế độ Chấm điểm. Mỗi buổi tập tự đối chiếu với bài giao: đúng độ khó, đúng tay, không chậm hơn tốc độ yêu cầu, đủ điểm và phủ ít nhất 90% bài thì tính ĐẠT.",
  },
  {
    icon: LineChart,
    title: "Giáo viên theo dõi",
    body: "Bảng theo dõi liệt kê mọi học sinh trong lớp, kể cả người chưa tập, với điểm cao nhất và số buổi của từng bài giao. Không có bước nộp bài thủ công.",
  },
];

const ENTRIES: { href: string; icon: typeof Users; title: string; body: string; cta: string }[] = [
  {
    href: "/classes",
    icon: Users,
    title: "Tôi là học sinh của trung tâm",
    body: "Nhập mã lớp giáo viên đưa, xem bài được giao và kết quả đã đạt.",
    cta: "Vào lớp",
  },
  {
    href: "/teach",
    icon: GraduationCap,
    title: "Tôi là giáo viên hoặc quản trị trung tâm",
    body: "Tạo lớp, giao bài, xem bảng theo dõi học sinh; quản trị thêm giáo viên và học sinh.",
    cta: "Lớp tôi dạy",
  },
];

export function TrungTamClient() {
  const [edu, setEdu] = useState<Plan | null | undefined>(undefined);
  useEffect(() => {
    listPlans()
      .then((plans) => setEdu(plans.find((p) => p.tier === "education") ?? null))
      .catch(() => setEdu(null));
  }, []);

  return (
    <>
      <PageHero
        {...PAGE_HERO.trungTam}
        actions={
          <>
            <Link href="/classes" className="btn-pill btn-mint" data-testid="enter-classes">
              <Users className="size-4" aria-hidden />
              Học sinh: vào lớp bằng mã
            </Link>
            <Link href="/teach" className="btn-pill btn-outline-light" data-testid="enter-teach">
              <GraduationCap className="size-4" aria-hidden />
              Giáo viên: lớp tôi dạy
            </Link>
          </>
        }
      />
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-10 px-5 py-10">
        <section aria-labelledby="cach-van-hanh">
          <p className="kicker">Cách vận hành</p>
          <h2 id="cach-van-hanh" className="mt-1 font-display text-2xl text-ink md:text-3xl">
            Từ hợp đồng tới buổi tập đầu tiên
          </h2>
          {/* 4 hàng dùng chung: biểu tượng, nhãn bước, tiêu đề, nội dung */}
          <ol className="mt-5 grid gap-x-4 gap-y-4 md:grid-cols-2 xl:grid-cols-4" data-testid="steps">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              return (
                <li
                  key={s.title}
                  style={{ gridRow: "span 4" }}
                  className="card grid grid-rows-subgrid gap-y-3 p-5"
                  data-reveal="fade-up"
                  data-reveal-delay={String(i * 100)}
                >
                  <span className="icon-circle">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <p className="self-end text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">Bước {i + 1}</p>
                  <h3 className="font-display text-lg leading-snug text-ink" data-row="title">
                    {s.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-ink-muted" data-row="body">
                    {s.body}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>

        {edu ? (
          <EducationPlan plan={edu} showPricingLink />
        ) : (
          <section className="rounded-2xl bg-stage px-6 py-7 text-sm text-on-stage-muted md:px-8" data-testid="education-plan">
            {edu === null
              ? "Không tải được thông tin gói Education từ máy chủ. Giá và giới hạn xem ở trang Bảng giá hoặc liên hệ trực tiếp."
              : "Đang tải thông tin gói Education..."}
          </section>
        )}

        {/* 2 thẻ lối vào: 3 hàng dùng chung (tiêu đề, mô tả, liên kết), biểu tượng chiếm cả 3 hàng */}
        <section className="grid gap-x-4 gap-y-4 md:grid-cols-2" aria-label="Lối vào lớp học" data-testid="entries">
          {ENTRIES.map((e) => {
            const Icon = e.icon;
            return (
              <Link
                key={e.href}
                href={e.href}
                style={{ gridRow: "span 3" }}
                className="card group grid grid-cols-[auto_minmax(0,1fr)] grid-rows-subgrid gap-x-4 gap-y-1.5 p-5 transition hover:border-brand/40"
              >
                <span className="icon-circle row-span-3 self-start">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="font-display text-lg text-ink" data-row="title">
                  {e.title}
                </span>
                <span className="text-sm text-ink-muted" data-row="body">
                  {e.body}
                </span>
                <span className="inline-flex items-center gap-1 pt-1 text-sm font-semibold text-brand" data-row="cta">
                  {e.cta} <ArrowRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden />
                </span>
              </Link>
            );
          })}
        </section>
      </div>
    </>
  );
}

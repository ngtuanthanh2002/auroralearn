"use client";

import { Check, Lock } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Lesson } from "@/lib/lessons/basics";
import { isUnlocked } from "@/lib/lessons/progress";

/**
 * Bản đồ bài học (khách 2026-11-22: "chia cấp độ, học xong bài 1 cái đi map lên bài 2 rồi dần dần"). Bài khóa không
 * bấm được, nhãn ghi rõ phải xong bài nào.
 *
 * Phong cách GenZ (2026-11-29, theo trang /co-ban mẫu): máy tính có dải stepper + vạch tiến độ và 7 thẻ level; điện
 * thoại là carousel vuốt ngang (scroll-padding để thẻ "hít" đúng lề 20 px, cả dải hiện cùng lúc chứ không từng thẻ).
 * Thẻ đang học có viền gradient xoay (CSS transform), thẻ khóa viền đứt nét.
 * Giữ nguyên các data-testid (lesson-map, lesson-node-i, lesson-progress-count) cho bộ test trình duyệt.
 */
export function LessonMap({
  lessons,
  completed,
  current,
  onSelect,
}: {
  lessons: Lesson[];
  completed: ReadonlySet<string>;
  current: number;
  onSelect: (index: number) => void;
}) {
  const ids = lessons.map((l) => l.id);
  const doneCount = ids.filter((id) => completed.has(id)).length;
  const pct = Math.round((doneCount / lessons.length) * 100);
  const trackPct = (current / Math.max(1, lessons.length - 1)) * 100;
  const scroller = useRef<HTMLOListElement>(null);

  // Điện thoại/tablet: cuộn carousel tới thẻ đang học
  useEffect(() => {
    const box = scroller.current;
    const el = box?.children[current] as HTMLElement | undefined;
    if (!box || !el || box.scrollWidth <= box.clientWidth + 4) return;
    const pad = parseFloat(getComputedStyle(box).scrollPaddingLeft) || 0;
    box.scrollTo({ left: box.scrollLeft + el.getBoundingClientRect().left - box.getBoundingClientRect().left - pad, behavior: "smooth" });
  }, [current]);

  return (
    <nav aria-label="Bản đồ bài học" data-testid="lesson-map">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="kicker">Lộ trình</p>
          <h2 className="mt-4 font-display text-3xl font-extrabold leading-[1.1] tracking-[-0.025em] text-ink md:text-[2.6rem]">
            7 level, mở khóa <span className="text-aurora-ink pr-[0.06em] font-serif font-semibold italic">từng bước một.</span>
          </h2>
        </div>
        <div className="flex rotate-[1.5deg] items-center gap-4 self-start rounded-2xl border-2 border-brand bg-white px-5 py-3.5 shadow-[5px_5px_0_var(--brand)] sm:self-auto">
          <div className="relative grid size-12 place-items-center rounded-full" style={{ background: `conic-gradient(var(--mint) ${pct * 3.6}deg, var(--surface-2) 0)` }}>
            <span className="grid size-9 place-items-center rounded-full bg-white font-display text-xs font-extrabold text-ink">{pct}%</span>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted">Tiến độ</p>
            <p className="font-display text-base font-bold text-ink" data-testid="lesson-progress-count">
              Đã xong {doneCount}/{lessons.length} bài
            </p>
          </div>
        </div>
      </div>

      {/* Stepper trang trí (máy tính) */}
      <div aria-hidden className="relative mt-12 hidden grid-cols-7 gap-4 xl:grid">
        <div className="absolute left-[calc((100%-96px)/14)] right-[calc((100%-96px)/14)] top-1/2 h-1 -translate-y-1/2 rounded-full bg-line">
          <div
            className="h-full rounded-full bg-linear-to-r from-mint to-flame transition-[width] duration-700"
            style={{ width: `${trackPct}%` }}
          />
        </div>
        {lessons.map((l, i) => {
          const done = completed.has(l.id);
          const open = isUnlocked(ids, completed, i);
          const active = i === current;
          return (
            <div key={l.id} className="relative flex justify-center">
              <span
                className={`relative grid size-11 place-items-center rounded-full text-sm font-bold ${
                  active
                    ? "bg-brand text-mint shadow-[0_0_0_6px_rgba(23,224,188,0.25)]"
                    : done
                      ? "bg-mint text-brand"
                      : open
                        ? "bg-white text-ink ring-2 ring-line-strong"
                        : "bg-surface-2 text-ink-muted ring-1 ring-line"
                }`}
              >
                {active && <span className="absolute inset-0 animate-ping-soft rounded-full bg-mint/40" />}
                {done && !active ? <Check className="size-5" strokeWidth={3} /> : !open ? <Lock className="size-4" /> : <span className="relative">{i + 1}</span>}
              </span>
            </div>
          );
        })}
      </div>

      <ol
        ref={scroller}
        className="scrollbar-none -mx-5 mt-8 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto overscroll-x-contain px-5 pb-6 pt-1 xl:mx-0 xl:mt-6 xl:grid xl:grid-cols-7 xl:overflow-visible xl:px-0"
      >
        {lessons.map((l, i) => {
          const done = completed.has(l.id);
          const open = isUnlocked(ids, completed, i);
          const active = i === current;
          const lockedBy = !open ? lessons[i - 1]?.title : null;
          return (
            <li
              key={l.id}
              className="w-[min(78%,18rem)] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] md:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)] xl:w-auto"
            >
              <button
                type="button"
                onClick={() => open && onSelect(i)}
                disabled={!open}
                aria-current={active ? "step" : undefined}
                aria-label={`Bài ${i + 1}: ${l.title}${done ? " (đã xong)" : open ? "" : `, khóa, hoàn thành bài ${i} (${lockedBy}) để mở`}`}
                title={!open && lockedBy ? `Hoàn thành bài ${i}: ${lockedBy} để mở` : l.title}
                data-testid={`lesson-node-${i}`}
                data-state={done ? "done" : open ? "open" : "locked"}
                className={`group relative flex h-full min-h-44 w-full flex-col items-start rounded-[20px] p-5 text-left transition-all duration-500 ${
                  active
                    ? "ring-spin bg-white shadow-[6px_6px_0_var(--brand)] xl:-translate-y-1 xl:rotate-[-1.5deg]"
                    : done
                      ? "border-2 border-brand bg-mint-soft shadow-[4px_4px_0_var(--brand)] hover:-translate-y-1"
                      : open
                        ? "border-2 border-brand bg-white shadow-[4px_4px_0_var(--brand)] hover:-translate-y-1"
                        : "cursor-not-allowed border-2 border-dashed border-brand/30 bg-white/60"
                }`}
              >
                <span className="flex w-full items-center justify-between">
                  <span
                    className={`relative grid size-10 place-items-center rounded-full text-sm font-bold xl:hidden ${
                      active ? "bg-brand text-mint" : done ? "bg-mint text-brand" : open ? "bg-white text-ink ring-2 ring-line-strong" : "bg-surface-2 text-ink-muted ring-1 ring-line"
                    }`}
                  >
                    {done && !active ? <Check className="size-5" strokeWidth={3} aria-hidden /> : !open ? <Lock className="size-4" aria-hidden /> : i + 1}
                  </span>
                  <span className="font-mono text-[11px] font-bold tracking-widest text-ink-muted">LV.0{i + 1}</span>
                </span>
                <span className={`mt-4 font-display text-[15px] font-bold leading-snug ${open ? "text-ink" : "text-ink-muted"}`}>{l.title}</span>
                {l.tagline && <span className="mt-1.5 text-[13px] leading-relaxed text-ink-muted xl:hidden">{l.tagline}</span>}
                <span className="mt-auto pt-5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                      active ? "border-2 border-brand bg-sun text-brand" : done ? "border-2 border-brand bg-mint text-brand" : open ? "border-2 border-brand bg-flame text-brand" : "text-ink-muted"
                    }`}
                  >
                    {active ? (
                      <>
                        <span className="size-1.5 rounded-full bg-mint" /> Đang học
                      </>
                    ) : done ? (
                      "Đã xong ✓"
                    ) : open ? (
                      "Sẵn sàng"
                    ) : (
                      "Đang khóa"
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-1 text-right text-xs font-semibold text-ink-muted xl:hidden">Vuốt để xem 7 level →</p>
    </nav>
  );
}

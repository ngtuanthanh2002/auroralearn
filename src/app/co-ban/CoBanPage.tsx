"use client";

import { useCallback, useEffect, useState } from "react";
import { CoBanHero } from "@/components/hero/CoBanHero";
import { LessonTheory } from "@/components/lesson/LessonTheory";
import { PracticeStage } from "@/components/practice/PracticeStage";
import { LessonRoadmap } from "@/components/roadmap/LessonRoadmap";
import { firstIncomplete, isUnlocked, LESSONS } from "@/lib/lessons";
import { readCompleted, writeCompleted } from "@/lib/progress";
import { useMediaQuery } from "@/components/ui/useMediaQuery";

const scrollToId = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

export function CoBanPage() {
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());
  const [current, setCurrent] = useState(0);
  const [step, setStep] = useState(0);
  // Màn cảm ứng không có bàn phím máy tính: mặc định ẩn chữ phím, người dùng vẫn bật lại được
  const touchOnly = useMediaQuery("(hover: none) and (pointer: coarse)");
  const [hintsPref, setHintsPref] = useState<boolean | null>(null);
  const showHints = hintsPref ?? !touchOnly;

  // Tiến độ lưu trên máy (localStorage): đọc sau khi mount để khớp HTML prerender
  useEffect(() => {
    const saved = readCompleted();
    if (saved.size === 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- đồng bộ một lần từ localStorage sau hydrate
    setCompleted(saved);
    setCurrent(firstIncomplete(saved));
  }, []);

  const lesson = LESSONS[current];
  const done = completed.has(lesson.id);

  const select = useCallback(
    (i: number, scroll = true) => {
      if (!isUnlocked(i, completed)) return;
      setCurrent(i);
      setStep(0);
      if (scroll) requestAnimationFrame(() => scrollToId("bai-hoc"));
    },
    [completed],
  );

  const complete = useCallback((id: string) => {
    setCompleted((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev).add(id);
      writeCompleted(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    const empty = new Set<string>();
    writeCompleted(empty);
    setCompleted(empty);
    setCurrent(0);
    setStep(0);
  }, []);

  return (
    <>
      <CoBanHero nextLevel={current} doneCount={completed.size} />

      <div className="relative">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[44rem] bg-[radial-gradient(60%_50%_at_15%_0%,rgba(23,224,188,0.12),transparent_70%),radial-gradient(50%_45%_at_90%_10%,rgba(79,123,255,0.12),transparent_70%)]"
        />
        <div className="relative flex flex-col gap-28 pt-24 md:gap-40 md:pt-36">
          <LessonRoadmap completed={completed} current={current} onSelect={(i) => select(i)} onReset={reset} />

          <LessonTheory
            lesson={lesson}
            index={current}
            step={step}
            onStep={setStep}
            onGoPractice={() => scrollToId("thuc-hanh")}
            canPrev={current > 0}
            canNext={current + 1 < LESSONS.length && isUnlocked(current + 1, completed)}
            onPrevLesson={() => select(current - 1, false)}
            onNextLesson={() => select(current + 1, false)}
            done={done}
          />

          <PracticeStage
            key={lesson.id}
            lesson={lesson}
            index={current}
            done={done}
            showHints={showHints}
            onToggleHints={() => setHintsPref(!showHints)}
            onComplete={complete}
            onNextLesson={() => select(current + 1)}
          />
        </div>
      </div>
    </>
  );
}

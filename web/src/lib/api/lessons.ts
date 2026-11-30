/** Tiến độ Học cơ bản trên máy chủ. Theo `server/app/routers/lessons.py` (khách 2026-11-22: học xong bài 1 mới mở bài 2). */
import { apiFetch } from "./client";

export interface LessonProgressItem {
  lessonId: string;
  completedAt: string;
  attempts: number;
  bestScore: number | null;
}

export function getLessonProgress(): Promise<{ items: LessonProgressItem[] }> {
  return apiFetch<{ items: LessonProgressItem[] }>("/lessons/progress");
}

export function saveLessonProgress(lessonId: string, score?: number): Promise<LessonProgressItem> {
  return apiFetch<LessonProgressItem>("/lessons/progress", {
    method: "POST",
    body: JSON.stringify({ lessonId, score }),
  });
}

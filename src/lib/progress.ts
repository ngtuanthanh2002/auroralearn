import { LESSON_IDS } from "./lessons";

const KEY = "aurora:co-ban:completed";

export function readCompleted(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(KEY);
    const arr: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((x): x is string => typeof x === "string" && LESSON_IDS.includes(x)));
  } catch {
    return new Set();
  }
}

export function writeCompleted(set: Set<string>) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify([...set]));
  } catch {
    /* chế độ ẩn danh / hết dung lượng: bỏ qua */
  }
}

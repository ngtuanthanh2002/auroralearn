"use client";

import { useEffect, type RefObject } from "react";

/**
 * Gắn `data-offscreen="true"` khi phần tử ra khỏi màn hình; CSS trong globals.css
 * sẽ tạm dừng mọi animation lặp bên trong. Không gây re-render React.
 */
export function useOffscreenPause(ref: RefObject<HTMLElement | null>, rootMargin = "120px") {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        el.dataset.offscreen = entry.isIntersecting ? "false" : "true";
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin]);
}

"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/** Tôn trọng "giảm chuyển động" của hệ điều hành cho mọi animation Motion. */
export function Providers({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

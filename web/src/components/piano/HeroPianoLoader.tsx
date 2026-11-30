"use client";

import dynamic from "next/dynamic";

// Tone.js / Web Audio chỉ chạy được trên trình duyệt → tắt SSR.
const HeroPiano = dynamic(() => import("./HeroPiano"), {
  ssr: false,
  loading: () => <div className="h-[216px] animate-pulse rounded-2xl bg-surface-2" />,
});

export function HeroPianoLoader() {
  return <HeroPiano />;
}

"use client";

import dynamic from "next/dynamic";
import { PageLoading } from "@/components/layout/PageLoading";
import { PAGE_HERO } from "@/lib/pageHeroes";

const PlayClient = dynamic(() => import("./PlayClient"), {
  ssr: false,
  loading: () => <PageLoading {...PAGE_HERO.play} />,
});

export function PlayLoader() {
  return <PlayClient />;
}

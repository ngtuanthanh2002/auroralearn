"use client";

import dynamic from "next/dynamic";
import { PageLoading } from "@/components/layout/PageLoading";
import { PAGE_HERO } from "@/lib/pageHeroes";

const ProgressClient = dynamic(() => import("./ProgressClient"), {
  ssr: false,
  loading: () => <PageLoading {...PAGE_HERO.progress} />,
});

export function ProgressLoader() {
  return <ProgressClient />;
}

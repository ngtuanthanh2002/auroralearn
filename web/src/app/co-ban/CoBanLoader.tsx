"use client";

import dynamic from "next/dynamic";
import { PageLoading } from "@/components/layout/PageLoading";
import { PAGE_HERO } from "@/lib/pageHeroes";

const CoBanClient = dynamic(() => import("./CoBanClient"), {
  ssr: false,
  loading: () => <PageLoading {...PAGE_HERO.coBan} />,
});

export function CoBanLoader() {
  return <CoBanClient />;
}

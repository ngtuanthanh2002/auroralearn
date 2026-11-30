"use client";

import dynamic from "next/dynamic";
import { PageLoading } from "@/components/layout/PageLoading";
import { PAGE_HERO } from "@/lib/pageHeroes";

// Dùng localStorage (token) → chỉ render phía client.
const UploadClient = dynamic(() => import("./UploadClient"), {
  ssr: false,
  loading: () => <PageLoading {...PAGE_HERO.upload} />,
});

export function UploadLoader() {
  return <UploadClient />;
}

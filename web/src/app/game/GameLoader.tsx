"use client";

import dynamic from "next/dynamic";
import { PageLoading } from "@/components/layout/PageLoading";
import { PAGE_HERO } from "@/lib/pageHeroes";

const GameClient = dynamic(() => import("./GameClient"), {
  ssr: false,
  loading: () => <PageLoading {...PAGE_HERO.game} />,
});

export function GameLoader() {
  return <GameClient />;
}

import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { GameLoader } from "./GameLoader";

export const metadata: Metadata = pageMetadata({
  title: "Mini game | Aurora",
  description:
    "Mũi tên rơi theo giai điệu Happy Birthday, bấm đúng lúc để ghi điểm và leo bảng xếp hạng.",
  path: "/game",
});

export default function GamePage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <GameLoader />
      </main>
      <AppFooter />
    </>
  );
}

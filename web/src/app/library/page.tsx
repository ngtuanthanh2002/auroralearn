import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import LibraryClient from "./LibraryClient";

export const metadata: Metadata = pageMetadata({
  title: "Thư viện bài hát | Aurora",
  description:
    "Chọn bài để học piano với nốt rơi, chấm từng nốt và từng phách. Ba bản phối dễ, vừa, khó; tách tay trái tay phải; chỉnh tốc độ và lặp từng ô nhịp.",
  path: "/library",
});

export default function LibraryPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <LibraryClient />
      </main>
      <AppFooter />
    </>
  );
}

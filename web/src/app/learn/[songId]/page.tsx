import type { Metadata } from "next";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { LearnLoader } from "./LearnLoader";

export const metadata: Metadata = {
  title: "Học bài | Aurora",
  description: "Luyện bài với nốt rơi theo phách, chấm từng nốt và từng phách, tách tay, chỉnh tốc độ và lặp từng ô nhịp.",
};

export default async function LearnPage(props: PageProps<"/learn/[songId]">) {
  const { songId } = await props.params;
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col">
        <LearnLoader songId={decodeURIComponent(songId)} />
      </main>
      <AppFooter />
    </>
  );
}

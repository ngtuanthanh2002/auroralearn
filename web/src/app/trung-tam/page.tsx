import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { TrungTamClient } from "./TrungTamClient";

export const metadata: Metadata = pageMetadata({
  title: "Dành cho trung tâm | Aurora",
  description:
    "Gói Education cho trung tâm âm nhạc: giáo viên tạo lớp và giao bài, học sinh luyện tại nhà được chấm tự động, trung tâm theo dõi tiến độ.",
  path: "/trung-tam",
});

export default function TrungTamPage() {
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col">
        <TrungTamClient />
      </main>
      <AppFooter />
    </>
  );
}

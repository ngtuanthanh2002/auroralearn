import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { CoBanLoader } from "./CoBanLoader";

export const metadata: Metadata = pageMetadata({
  title: "Học cơ bản | Aurora",
  description:
    "Học piano từ con số 0 qua 7 level: tên nốt, số ngón tay, tay trái, phím đen, hợp âm ba, nhịp và trường độ, bài hát đầu tiên. Có hình minh họa, bài tập chấm ngay, câu đố luyện tai.",
  path: "/co-ban",
});

export default function CoBanPage() {
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col">
        <CoBanLoader />
      </main>
      <AppFooter />
    </>
  );
}

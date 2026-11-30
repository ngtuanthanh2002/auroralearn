import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { PlayLoader } from "./PlayLoader";

export const metadata: Metadata = pageMetadata({
  title: "Chơi tự do | Aurora",
  description:
    "Chơi piano, đàn tranh, đàn nguyệt ngay trên trình duyệt bằng chuột, cảm ứng, bàn phím máy tính, đàn MIDI, micro hoặc camera nhận ngón tay. Miễn phí, không cần đăng nhập.",
  path: "/play",
});

export default function PlayPage() {
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col">
        <PlayLoader />
      </main>
      <AppFooter />
    </>
  );
}

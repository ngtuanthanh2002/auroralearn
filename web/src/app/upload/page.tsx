import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { UploadLoader } from "./UploadLoader";

export const metadata: Metadata = privateMetadata("Thêm bài hát | Aurora");

export default function UploadPage() {
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col">
        <UploadLoader />
      </main>
      <AppFooter />
    </>
  );
}

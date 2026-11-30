import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { ProgressLoader } from "./ProgressLoader";

export const metadata: Metadata = privateMetadata("Tiến độ | Aurora");

export default function ProgressPage() {
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col">
        <ProgressLoader />
      </main>
      <AppFooter />
    </>
  );
}

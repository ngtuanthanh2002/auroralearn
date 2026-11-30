import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { TeachLoader } from "./TeachLoader";

export const metadata: Metadata = privateMetadata("Lớp tôi dạy | Aurora");

export default function TeachPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <TeachLoader />
      </main>
      <AppFooter />
    </>
  );
}

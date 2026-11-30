import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { ClassesLoader } from "./ClassesLoader";

export const metadata: Metadata = privateMetadata("Lớp học của tôi | Aurora");

export default function ClassesPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <ClassesLoader />
      </main>
      <AppFooter />
    </>
  );
}

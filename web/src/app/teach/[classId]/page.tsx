import type { Metadata } from "next";
import { AppFooter } from "@/components/layout/AppFooter";
import { privateMetadata } from "@/lib/seo";
import { AppHeader } from "@/components/layout/AppHeader";
import { ClassDetailLoader } from "./ClassDetailLoader";

export const metadata: Metadata = privateMetadata("Lớp tôi dạy | Aurora");

export default async function TeachClassPage(props: PageProps<"/teach/[classId]">) {
  const { classId } = await props.params;
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <ClassDetailLoader classId={decodeURIComponent(classId)} />
      </main>
      <AppFooter />
    </>
  );
}

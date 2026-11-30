import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { AdminOrgsLoader } from "./AdminOrgsLoader";

export const metadata: Metadata = privateMetadata("Quản lý trung tâm | Aurora");

export default function AdminOrgsPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <AdminOrgsLoader />
      </main>
      <AppFooter />
    </>
  );
}

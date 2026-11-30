import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { AdminLoader } from "./AdminLoader";

export const metadata: Metadata = privateMetadata("Quản trị | Aurora");

export default function AdminPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <AdminLoader />
      </main>
      <AppFooter />
    </>
  );
}

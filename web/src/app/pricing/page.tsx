import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import PricingClient from "./PricingClient";

export const metadata: Metadata = pageMetadata({
  title: "Bảng giá | Aurora",
  description:
    "Gói Free, Premium, Pay-per-song và gói Education dành cho trung tâm âm nhạc, kèm giới hạn của từng gói.",
  path: "/pricing",
});

export default function PricingPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <PricingClient />
      </main>
      <AppFooter />
    </>
  );
}

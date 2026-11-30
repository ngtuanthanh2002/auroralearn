import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { BillingResultLoader } from "./BillingResultLoader";

export const metadata: Metadata = privateMetadata("Kết quả thanh toán | Aurora");

export default function BillingResultPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <BillingResultLoader />
      </main>
      <AppFooter />
    </>
  );
}

import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { VerifyEmailLoader } from "./VerifyEmailLoader";

export const metadata: Metadata = privateMetadata("Xác minh email | Aurora");

export default function VerifyEmailPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <VerifyEmailLoader />
      </main>
      <AppFooter />
    </>
  );
}

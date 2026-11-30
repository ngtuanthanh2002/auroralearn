import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { ResetPasswordLoader } from "./ResetPasswordLoader";

export const metadata: Metadata = privateMetadata("Đặt lại mật khẩu | Aurora");

export default function ResetPasswordPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <ResetPasswordLoader />
      </main>
      <AppFooter />
    </>
  );
}

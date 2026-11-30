import type { Metadata } from "next";
import { privateMetadata } from "@/lib/seo";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import ForgotPasswordClient from "./ForgotPasswordClient";

export const metadata: Metadata = privateMetadata("Quên mật khẩu | Aurora");

export default function ForgotPasswordPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <ForgotPasswordClient />
      </main>
      <AppFooter />
    </>
  );
}

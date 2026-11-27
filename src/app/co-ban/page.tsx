import type { Metadata } from "next";
import { CoBanPage } from "./CoBanPage";

export const metadata: Metadata = {
  title: "Học cơ bản",
  alternates: { canonical: "/co-ban" },
};

export default function Page() {
  return <CoBanPage />;
}

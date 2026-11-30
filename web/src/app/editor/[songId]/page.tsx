import type { Metadata } from "next";
import { AppFooter } from "@/components/layout/AppFooter";
import { privateMetadata } from "@/lib/seo";
import { AppHeader } from "@/components/layout/AppHeader";
import { EditorLoader } from "./EditorLoader";

export const metadata: Metadata = privateMetadata("Sửa bài | Aurora");

export default async function EditorPage(props: PageProps<"/editor/[songId]">) {
  const { songId } = await props.params;
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col">
        <EditorLoader songId={decodeURIComponent(songId)} />
      </main>
      <AppFooter />
    </>
  );
}

"use client";

import dynamic from "next/dynamic";

const EditorClient = dynamic(() => import("./EditorClient"), {
  ssr: false,
  loading: () => <div className="mx-auto h-[70vh] w-full max-w-7xl animate-pulse rounded-3xl bg-surface-2" />,
});

export function EditorLoader({ songId }: { songId: string }) {
  return <EditorClient songId={songId} />;
}

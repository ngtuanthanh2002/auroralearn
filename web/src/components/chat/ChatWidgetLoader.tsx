"use client";

import dynamic from "next/dynamic";

/** Trợ lý chỉ dựng ở trình duyệt (đọc localStorage, gọi API) nên tải động, không dựng ở máy chủ. */
const ChatWidget = dynamic(() => import("./ChatWidget").then((m) => m.ChatWidget), { ssr: false });

export function ChatWidgetLoader() {
  return <ChatWidget />;
}

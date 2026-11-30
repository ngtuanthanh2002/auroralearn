import type { Metadata, Viewport } from "next";
import { ChatWidgetLoader } from "@/components/chat/ChatWidgetLoader";
import { RevealObserver } from "@/components/motion/RevealObserver";
import { ToastHost } from "@/components/ui/ToastHost";
import { SITE_NAME, SITE_URL } from "@/lib/seo";
import { ABOUT_AURORA } from "@/lib/siteContact";
import { Be_Vietnam_Pro, Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["latin", "vietnamese"],
  weight: ["300", "400", "500", "600", "700", "800"],
});

// Chữ tiêu đề: Plus Jakarta Sans, đúng font tiêu đề của mẫu MelodyMentor khách gửi 2026-10-22 (đo trên demo gốc:
// h1 80 px / h2 39 px, weight 700). Có subset tiếng Việt (kiểm `font-data.json` của next/font). Mẫu dùng Jost cho
// chữ thân nhưng Jost KHÔNG có bộ dấu tiếng Việt nên thân giữ Be Vietnam Pro. Thay Playfair Display (chữ có chân)
// vì mẫu toàn chữ không chân.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700", "800"],
});

// Phong cách GenZ (2026-11-29): chữ có chân in nghiêng CHỈ dùng cho từ nhấn trong tiêu đề ("vibe", "từng phách"...),
// trộn với chữ không chân đậm. Playfair có subset tiếng Việt.
const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600"],
  style: ["italic"],
});

// SITE_URL (lib/seo.ts): tên miền chính, cần cho ảnh chia sẻ `opengraph-image.jpg` có địa chỉ tuyệt đối khi dán link
// lên Facebook, Zalo, và cho thẻ canonical.

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // Tab trình duyệt chỉ hiện khoảng 30 ký tự (user báo 2026-10-25 bị cắt ở "camera v...") nên giữ ngắn.
  title: "Aurora | Học piano bằng AI",
  description: ABOUT_AURORA,
  applicationName: SITE_NAME,
  keywords: [
    "học piano online",
    "học piano bằng AI",
    "piano ảo",
    "học đàn tranh",
    "đàn nguyệt",
    "chấm điểm piano",
    "camera nhận diện ngón tay",
    "học nhạc cho người mới",
    "MIDI",
    "Aurora",
  ],
  category: "education",
  // Không đặt canonical ở đây: trang con thừa hưởng sẽ trỏ nhầm về trang chủ. Mỗi trang công khai tự khai (lib/seo.ts).
  openGraph: { siteName: SITE_NAME, locale: "vi_VN", type: "website", url: "/", title: "Aurora | Học piano bằng AI", description: ABOUT_AURORA },
  twitter: { card: "summary_large_image", title: "Aurora | Học piano bằng AI", description: ABOUT_AURORA },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  themeColor: "#0b1236",
  width: "device-width",
  initialScale: 1,
};

// Chạy trước khi trang được vẽ: chỉ bật ẩn-rồi-hiện (RevealObserver) khi trình duyệt có JavaScript và người dùng không
// bật "giảm chuyển động". Đặt ở đây để không có khoảnh khắc nội dung hiện rồi mới biến mất.
const MOTION_SCRIPT =
  "try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&'IntersectionObserver' in window)document.documentElement.dataset.motion='on'}catch(e){}";

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: thuộc tính data-motion do script trên đặt trước khi React chạy
    <html lang="vi" className={`${beVietnam.variable} ${jakarta.variable} ${playfair.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <RevealObserver />
        <ChatWidgetLoader />
        <ToastHost />
      </body>
    </html>
  );
}

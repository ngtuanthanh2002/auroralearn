import type { Metadata } from "next";

/**
 * Cấu hình SEO dùng chung (2026-11-29): tên miền chính, tên site, các trang công khai cho sitemap và hàm tạo metadata
 * cho từng trang (tiêu đề, mô tả, đường dẫn chuẩn canonical, Open Graph, Twitter).
 *
 * Tên miền chính thức từ 2026-10-25 (trước đó là pianofpt.vercel.app, vẫn mở được). Đặt NEXT_PUBLIC_SITE_URL để đổi.
 */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://auroralearn.id.vn";
export const SITE_NAME = "Aurora";

/** Trang công khai, cho máy tìm kiếm index (dùng trong sitemap.xml). */
export const PUBLIC_ROUTES: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" | "yearly" }[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/co-ban", priority: 0.9, changeFrequency: "monthly" },
  { path: "/play", priority: 0.8, changeFrequency: "monthly" },
  { path: "/library", priority: 0.8, changeFrequency: "weekly" },
  { path: "/pricing", priority: 0.7, changeFrequency: "monthly" },
  { path: "/trung-tam", priority: 0.7, changeFrequency: "monthly" },
  { path: "/game", priority: 0.5, changeFrequency: "monthly" },
  { path: "/login", priority: 0.4, changeFrequency: "yearly" },
  { path: "/dieu-khoan", priority: 0.3, changeFrequency: "yearly" },
];

/** Trang cá nhân / quản trị / thao tác một lần: không cho index (robots.txt + thẻ noindex). */
export const PRIVATE_PREFIXES = [
  "/admin",
  "/teach",
  "/classes",
  "/progress",
  "/upload",
  "/editor",
  "/billing",
  "/verify-email",
  "/reset-password",
  "/forgot-password",
];

/** Ảnh chia sẻ chung (logo khách gửi, app/opengraph-image.jpg, 1254x1254). Khai báo lại vì trang nào đặt openGraph riêng thì
 * Next thay cả khối openGraph của trang cha, mất ảnh. */
const SHARE_IMAGE = { url: "/opengraph-image.jpg", width: 1254, height: 1254, alt: "Logo Aurora: chữ AURORA màu xanh navy đặt trên dãy phím đàn màu xanh mint" };

/** Metadata của một trang công khai: tiêu đề, mô tả, canonical và thẻ chia sẻ mạng xã hội (kèm ảnh chia sẻ). */
export function pageMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: SITE_NAME, locale: "vi_VN", type: "website", images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [SHARE_IMAGE.url] },
  };
}

/** Metadata của trang riêng tư: vẫn có tiêu đề cho tab trình duyệt nhưng không cho máy tìm kiếm index. */
export function privateMetadata(title: string): Metadata {
  return { title, robots: { index: false, follow: false } };
}

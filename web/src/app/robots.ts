import type { MetadataRoute } from "next";
import { PRIVATE_PREFIXES, SITE_URL } from "@/lib/seo";

/** robots.txt: cho index trang công khai, chặn trang cá nhân / quản trị, chỉ đường tới sitemap. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PREFIXES },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}

import type { MetadataRoute } from "next";

/** Web app manifest: tên, màu thương hiệu, biểu tượng khi "Thêm vào màn hình chính" trên điện thoại. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Aurora | Học piano bằng AI",
    short_name: "Aurora",
    description: "Luyện piano, đàn tranh, đàn nguyệt với AI chấm từng nốt, từng phách ngay trên trình duyệt.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f8fb",
    theme_color: "#0b1236",
    lang: "vi",
    categories: ["education", "music"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}

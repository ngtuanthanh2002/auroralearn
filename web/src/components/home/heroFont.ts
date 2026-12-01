import { Baloo_2 } from "next/font/google";

/**
 * Font chữ tròn cho "CỦA BẠN" ở hero trang chủ (user 2026-12-01: Plus Jakarta "cứng, không hợp với chữ vibe" in nghiêng
 * uốn lượn). Baloo 2 có subset tiếng Việt. Khai báo ở file riêng, chỉ trang chủ import, nên trang khác không tải font này.
 */
export const roundFont = Baloo_2({
  subsets: ["latin", "vietnamese"],
  weight: ["800"],
  display: "swap",
});

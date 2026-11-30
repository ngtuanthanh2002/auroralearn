/**
 * Thông tin liên hệ hiển thị ở thanh trên cùng của header và footer (mẫu MelodyMentor có email, điện thoại, mạng xã hội).
 *
 * Giá trị mặc định là thông tin khách gửi ngày 2026-10-24 (email, điện thoại, giờ hỗ trợ, Facebook). Biến
 * `NEXT_PUBLIC_*` trên Vercel vẫn ghi đè được; đặt biến thành chuỗi rỗng KHÔNG ẩn được mục (rỗng = dùng mặc định).
 * Kênh nào khách chưa gửi (Instagram, TikTok, YouTube, Zalo, địa chỉ) thì để trống, khối tương ứng tự ẩn; không điền
 * địa chỉ giả kiểu "support@domain.tld" như demo của mẫu.
 */
export interface SocialLink {
  label: string;
  href: string;
}

const env = (v: string | undefined, fallback: string | null = null): string | null => (v && v.trim() ? v.trim() : fallback);

export const CONTACT = {
  email: env(process.env.NEXT_PUBLIC_CONTACT_EMAIL, "aurora.officialvn@gmail.com"),
  phone: env(process.env.NEXT_PUBLIC_CONTACT_PHONE, "036 2580 145"),
  /** Giờ hỗ trợ, khách không ghi ngày trong tuần nên chỉ hiện khung giờ. */
  hours: env(process.env.NEXT_PUBLIC_CONTACT_HOURS, "7:00 - 22:00"),
  address: env(process.env.NEXT_PUBLIC_CONTACT_ADDRESS),
};

const SOCIAL_ENV: [string, string | undefined, string?][] = [
  ["Facebook", process.env.NEXT_PUBLIC_SOCIAL_FACEBOOK, "https://www.facebook.com/share/1D6KoYYbE3/"],
  ["Instagram", process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM],
  ["TikTok", process.env.NEXT_PUBLIC_SOCIAL_TIKTOK],
  ["YouTube", process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE],
  ["Zalo", process.env.NEXT_PUBLIC_SOCIAL_ZALO],
];

export const SOCIAL: SocialLink[] = SOCIAL_ENV.flatMap(([label, raw, fallback]) => {
  const href = env(raw, fallback ?? null);
  return href ? [{ label, href }] : [];
});

/** Số điện thoại dạng bấm gọi được: bỏ dấu cách, chấm, ngoặc. */
export const telHref = (phone: string): string => `tel:${phone.replace(/[^+\d]/g, "")}`;

/** Giới thiệu đơn vị, nguyên văn khách gửi 2026-10-24. Dùng ở footer và mô tả trang khi chia sẻ lên mạng xã hội. */
export const ABOUT_AURORA =
  "AURORA là nền tảng web ứng dụng AI giúp người dùng học và chơi piano từ bài hát yêu thích. Nền tảng kết hợp phân tích bài hát, tạo bài học, luyện tập trên piano ảo, đánh giá và theo dõi tiến độ trong một quy trình liền mạch.";

/** Thư đăng ký gói Education: tiêu đề không dấu để mọi ứng dụng thư mở đúng. */
export const educationMailto = (email: string): string =>
  `mailto:${email}?subject=${encodeURIComponent("Dang ky goi Education Aurora")}`;

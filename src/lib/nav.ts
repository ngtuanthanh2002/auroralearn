export interface NavItem {
  href: string;
  label: string;
}

/** Trang duy nhất có nội dung trong bản này. Các link khác vẫn hiển thị nhưng chưa dẫn đi đâu. */
export const LIVE_ROUTE = "/co-ban";

export const MAIN_NAV: NavItem[] = [
  { href: "/co-ban", label: "Học cơ bản" },
  { href: "/play", label: "Chơi tự do" },
  { href: "/library", label: "Thư viện bài" },
  { href: "/upload", label: "Thêm bài hát" },
  { href: "/progress", label: "Tiến độ" },
  { href: "/pricing", label: "Bảng giá" },
];

export const CENTER_LINK: NavItem = { href: "/trung-tam", label: "Dành cho trung tâm" };
export const LOGIN_LINK: NavItem = { href: "/login", label: "Đăng nhập" };

export const FOOTER_PRACTICE: NavItem[] = [
  { href: "/co-ban", label: "Học cơ bản" },
  { href: "/play", label: "Chơi tự do" },
  { href: "/library", label: "Thư viện bài" },
  { href: "/upload", label: "Thêm bài hát" },
];

export const FOOTER_ACCOUNT: NavItem[] = [
  { href: "/pricing", label: "Bảng giá" },
  { href: "/trung-tam", label: "Dành cho trung tâm" },
  { href: "/progress", label: "Tiến độ" },
  { href: "/login", label: "Đăng nhập" },
  { href: "/login?tab=register", label: "Tạo tài khoản" },
];

export const LEGAL: NavItem[] = [
  { href: "/dieu-khoan", label: "Điều khoản sử dụng" },
  { href: "/dieu-khoan#quyen-cua-ban", label: "Quyền với bài tải lên" },
  { href: "/dieu-khoan#bao-vi-pham", label: "Báo vi phạm bản quyền" },
];

export const CONTACT = {
  email: "aurora.officialvn@gmail.com",
  phone: "036 2580 145",
  phoneHref: "tel:0362580145",
  hours: "7:00 - 22:00",
  facebook: "https://www.facebook.com/share/1D6KoYYbE3/",
};

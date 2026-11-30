import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Trang chơi cũ theo từng bài (/game/<mã bài>): game nay chỉ có một bài ở /game.
  async redirects() {
    return [{ source: "/game/:path+", destination: "/game", permanent: false }];
  },
  async headers() {
    return [
      {
        // Header bảo mật cho mọi trang (theo docs Next 16: next-config-js/headers.md).
        // - frame-ancestors 'none' + X-Frame-Options: không cho trang khác nhúng Aurora vào iframe để lừa người đang đăng
        //   nhập bấm "Xóa bài", "Cấp gói", "Mua" (clickjacking).
        // - Chưa đặt CSP đầy đủ (script-src, connect-src...): MediaPipe cần wasm + worker, Tone/OSMD/API ở nguồn khác nhau,
        //   đặt sai là hỏng camera và âm thanh; cần thử trên trình duyệt thật từng trang trước khi bật.
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Mẫu âm (piano, đàn tranh) là file tĩnh không bao giờ đổi nội dung. Mặc định của Vercel là
        // `max-age=0, must-revalidate` nên mỗi lần mở trang lại tốn 30 lượt hỏi lại máy chủ; trên mạng di động
        // yếu đó là vài chục giây. Ghim bộ nhớ đệm để lần thứ hai không tốn request nào.
        source: "/audio/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;

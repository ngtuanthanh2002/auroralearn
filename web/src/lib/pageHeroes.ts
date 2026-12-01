/**
 * Chữ trên dải tiêu đề (PageHero) của các trang công cụ tải code chậm (`next/dynamic`). Khung chờ (`PageLoading`) và
 * trang thật dùng CHUNG chuỗi này để lúc code tải xong dải tiêu đề không đổi gì. Trước 2026-10-25 khung chờ là một
 * khối xám không có dải tiêu đề: bấm menu là đầu trang chớp navy -> xám -> navy (user: "bị giật giật bị lag").
 *
 * File này không import gì, để Loader dùng được mà không kéo cả component trang vào gói JS đầu tiên.
 */
/**
 * Phần cuối tiêu đề được in nghiêng chuyển sắc trong PageHero (phong cách GenZ 2026-11-29). Tra theo đúng chuỗi tiêu
 * đề nên mọi nơi gọi PageHero/SignInRequired với tiêu đề này đều tự có từ nhấn, không phải sửa từng trang.
 */
export const HERO_ACCENT: Record<string, string> = {
  "Học cơ bản": "cơ bản",
  "Chơi tự do": "tự do",
  "Thư viện bài hát": "bài hát",
  "Thêm bài hát": "bài hát",
  "Tiến độ của bạn": "của bạn",
  "Lớp học của tôi": "của tôi",
  "Lớp tôi dạy": "tôi dạy",
  "Dành cho trung tâm": "trung tâm",
  "Mini game": "game",
  "Quản trị": "trị",
  "Quản lý trung tâm": "trung tâm",
  "Chọn gói phù hợp": "phù hợp",
  "Điều khoản sử dụng": "sử dụng",
};

export const PAGE_HERO = {
  admin: {
    title: "Quản trị",
    subtitle: "Số liệu toàn hệ thống, người dùng, đối soát thanh toán và tình trạng máy chủ.",
  },
  adminOrgs: {
    title: "Quản lý trung tâm",
    subtitle: "Mở tài khoản trung tâm sau khi ký hợp đồng gói Education, rồi thêm quản trị viên và giáo viên của trung tâm.",
  },
  trungTam: {
    title: "Dành cho trung tâm",
    subtitle:
      "Với gói Education, giáo viên dễ dàng tạo lớp, giao bài tập và theo dõi kết quả luyện tập của từng học viên. Học sinh chủ động luyện tập tại nhà với hệ thống chấm điểm tự động, giúp trung tâm quản lý tiến độ học tập hiệu quả hơn!",
  },
  classes: {
    title: "Lớp học của tôi",
    subtitle: "Bài giáo viên giao và kết quả hệ thống ghi nhận cho bạn, gom gọn một chỗ.",
  },
  coBan: {
    title: "Học cơ bản",
    subtitle:
      "7 level từ con số 0: tên nốt, số ngón, tay trái, phím đen, hợp âm, nhịp và bài hát đầu tay. Học bằng hình, chấm điểm tức thì, có câu đố luyện tai; xong level trước mới mở level sau, y như chơi game. Chuột, cảm ứng, bàn phím máy tính hay đàn MIDI đều chiến được.",
  },
  game: {
    title: "Mini game",
    subtitle:
      "Sẵn sàng thử thách đôi tay chưa? Đón mũi tên rơi theo giai điệu Happy Birthday quen thuộc! 15 giây đầu dễ thở, sau đó tốc độ tăng dần. Bạn có đúng 1 lượt để chốt điểm cao nhất, quẩy hết mình rồi leo top nha!",
    width: "6xl",
  },
  play: {
    title: "Chơi tự do",
    subtitle:
      "Không bài, không chấm, chỉ có bạn và cây đàn. Bấm chuột hoặc chạm màn hình, gõ bàn phím máy tính (phím trắng là hàng chữ Q và A, phím đen là hàng số, chữ in sẵn trên từng phím), hoặc nối đàn MIDI, micro.",
  },
  teach: {
    title: "Lớp tôi dạy",
    subtitle: "Tạo lớp, đưa mã cho học sinh, giao bài và theo dõi kết quả từng em. Gọn trong một màn.",
  },
  upload: {
    title: "Thêm bài hát",
    subtitle:
      "Bài bạn mê, Aurora biến thành bài học. File MIDI/MusicXML được đọc chính xác từng nốt; ảnh sheet và file âm thanh do máy đọc nên có thể chưa chuẩn 100%, bạn chỉnh lại được trong trình chỉnh sửa.",
    width: "5xl",
  },
  progress: {
    title: "Tiến độ của bạn",
    subtitle: "Nhìn lại cột mốc đã đạt được, chinh phục thử thách mới và nhận lộ trình luyện tập cá nhân hóa dành riêng cho bạn.",
    width: "6xl",
  },
} as const;

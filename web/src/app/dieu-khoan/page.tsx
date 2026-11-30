import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { PageHero } from "@/components/layout/PageHero";

export const metadata: Metadata = pageMetadata({
  title: "Điều khoản sử dụng | Aurora",
  description:
    "Quy định về nội dung người dùng tải lên, bản quyền và cách báo vi phạm trên Aurora.",
  path: "/dieu-khoan",
});

/**
 * Điều khoản sử dụng (khách yêu cầu 2026-09-19 vì lo bản quyền bài người dùng tải lên; 2026-10-05 thêm cam kết không
 * khai thác bài của người dùng). Mỗi câu mô tả ĐÚNG cách hệ thống đang chạy, đối chiếu với code:
 * - chủ bài, admin, học sinh của lớp được giao mới đọc được bài riêng tư: `services/songs.can_read`, `assigned_to_user`;
 * - chỉ chủ bài và admin tải được file MIDI/MusicXML: `routers/songs._get_downloadable` (người xem bài công khai vẫn nhận
 *   dữ liệu nốt để chơi và bản sheet hiển thị, nên trang chỉ hứa "không cung cấp chức năng tải", không hứa hơn);
 * - tắt công khai có hiệu lực ngay: `services/songs.set_visibility`;
 * - xóa bài xóa phiên bản, buổi tập, bài giao, file: `services/songs.delete_song_record`;
 * - file gốc bị xóa khi job xong hoặc hỏng, dataset Kaggle bị xóa, runner dọn /kaggle/working: `services/dispatcher.py`,
 *   `kaggle/runner.py clean_working`;
 * - không có đoạn code nào dùng bài người dùng để huấn luyện mô hình;
 * - trợ lý chỉ gửi câu hỏi + sổ tay sản phẩm + đường dẫn trang tới Gemini: `services/chat.py`.
 * Đổi một trong các hành vi trên thì phải sửa trang này. Văn bản pháp lý chính thức cần luật sư duyệt trước khi áp dụng.
 */
export default function TermsPage() {
  return (
    <>
      <AppHeader />
      <main className="flex-1">
        <PageHero width="3xl" title="Điều khoản sử dụng" subtitle="Cập nhật ngày 05/10/2026." />
        <article className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-10 text-[15px] leading-7 text-ink">

          <Section title="1. Dịch vụ">
            <p>
              Aurora là ứng dụng luyện đàn: người dùng nhập bản nhạc (file MIDI, MusicXML, file âm thanh hoặc ảnh sheet),
              hệ thống chuyển thành nốt nhạc để luyện tập, chấm nốt và nhịp, theo dõi tiến độ.
            </p>
          </Section>

          <Section title="2. Quyền của bạn đối với bài tải lên" id="quyen-cua-ban">
            <p className="rounded-2xl border border-line bg-surface-2/60 px-4 py-3">
              <strong>Bài bạn tải lên, kể cả bài do bạn tự sáng tác, vẫn thuộc về bạn.</strong> Tải bài lên Aurora không
              chuyển giao cho Aurora bất kỳ quyền tác giả hay quyền sở hữu nào.
            </p>
            <p>Aurora chỉ dùng bài của bạn để phục vụ chính bạn: lưu trữ, chuyển thành nốt nhạc, hiển thị để bạn luyện tập và chấm điểm. Aurora cam kết <strong>không</strong>:</p>
            <ul className="list-disc space-y-2 pl-5">
              <li>bán, cho thuê, cấp phép hay chuyển bài của bạn cho bất kỳ cá nhân, tổ chức nào;</li>
              <li>dùng bài của bạn để huấn luyện hay cải tiến mô hình trí tuệ nhân tạo;</li>
              <li>đưa bài của bạn vào bài mẫu, quảng cáo hay tài liệu giới thiệu sản phẩm;</li>
              <li>khai thác thương mại bài của bạn dưới bất kỳ hình thức nào khác.</li>
            </ul>
            <p>
              Nếu muốn dùng bài của bạn ngoài phạm vi trên, Aurora phải liên hệ xin phép riêng và chỉ dùng khi bạn đồng ý
              bằng văn bản.
            </p>
            <p className="font-semibold">Ai xem được bài của bạn:</p>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                Bài <strong>mặc định là riêng tư</strong>: chỉ bạn xem được. Quản trị viên chỉ mở bài khi cần xử lý sự cố,
                kiểm duyệt hoặc báo cáo vi phạm.
              </li>
              <li>Nếu bạn là giáo viên và giao bài cho lớp, học sinh trong lớp đó luyện được bài khi bài còn được giao.</li>
              <li>
                Muốn đưa bài vào thư viện chung, bạn gửi đề nghị công khai; bài chỉ hiện với người khác sau khi quản trị
                viên duyệt. Khi đó người khác luyện bài ngay trên Aurora; Aurora{" "}
                <strong>không cung cấp chức năng tải file MIDI/MusicXML</strong> của bài cho người khác (chỉ bạn tải
                được).
              </li>
              <li>
                Bạn chuyển bài về riêng tư hoặc xóa bài <strong>bất cứ lúc nào</strong>, có hiệu lực ngay. Sửa nội dung bài
                đã công khai thì bài phải được duyệt lại.
              </li>
            </ul>
          </Section>

          <Section title="3. Trách nhiệm của bạn khi tải lên">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                Khi tải một bản nhạc lên, bạn xác nhận mình có quyền sử dụng bản nhạc đó: bản nhạc do bạn sáng tác hoặc sở
                hữu, đã hết thời hạn bảo hộ, hoặc được chủ sở hữu cho phép. Hệ thống ghi lại thời điểm bạn xác nhận.
              </li>
              <li>Không tải lên bản nhạc bạn không có quyền sử dụng.</li>
              <li>Trung tâm và giáo viên chịu trách nhiệm về quyền sử dụng tài liệu mình giao cho học sinh.</li>
            </ul>
          </Section>

          <Section title="4. Dữ liệu hệ thống lưu và nơi xử lý">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                Để chuyển file âm thanh và ảnh sheet thành nốt nhạc, Aurora gửi file lên máy chủ tính toán Kaggle (của
                Google) dưới dạng dữ liệu riêng tư trên tài khoản của Aurora. Khi xử lý xong, kể cả khi xử lý lỗi, file gốc
                bị <strong>xóa trên máy chủ của Aurora và trên Kaggle</strong>; hệ thống chỉ giữ bản nốt nhạc đã chuyển
                đổi để bạn luyện tập. Bản nốt nhạc của lần xử lý còn nằm trong lịch sử xử lý riêng tư trên tài khoản Kaggle
                của Aurora, không ai khác xem được.
              </li>
              <li>
                File MIDI và MusicXML không cần xử lý qua Kaggle: hệ thống đọc ngay trên máy chủ của Aurora rồi lưu bản nốt
                nhạc.
              </li>
              <li>
                Xóa một bài thì bản nốt nhạc, các phiên bản đã sửa, file xuất và lịch sử luyện tập của bài đó cũng bị xóa
                khỏi cơ sở dữ liệu và kho file của Aurora.
              </li>
              <li>
                Tin nhắn bạn gửi cho trợ lý trong web được chuyển tới dịch vụ Gemini của Google để tạo câu trả lời. Trợ lý
                không gửi kèm bài nhạc của bạn.
              </li>
              <li>
                Đánh giá trải nghiệm bạn gửi sau khi chơi xong một bài được lưu để Aurora cải thiện sản phẩm. Aurora chỉ
                trích dẫn nhận xét khi bạn đánh dấu cho phép, và không kèm tên hay email của bạn.
              </li>
            </ul>
          </Section>

          <Section title="5. Báo vi phạm bản quyền" id="bao-vi-pham">
            <p>
              Nếu bạn là chủ sở hữu (hoặc được ủy quyền) và thấy một bài trong thư viện chung vi phạm quyền của mình, bấm
              nút <strong>Báo vi phạm</strong> ở bài đó trong <Link href="/library" className="font-semibold text-brand underline">Thư viện</Link>.
              Không cần tài khoản. Vui lòng cung cấp:
            </p>
            <ul className="list-disc space-y-2 pl-5">
              <li>Họ tên và email để nhận kết quả xử lý;</li>
              <li>Mô tả tác phẩm bị vi phạm và lý do;</li>
              <li>Đường dẫn tới bản gốc hoặc bằng chứng quyền sở hữu (nếu có).</li>
            </ul>
            <p>
              Quản trị viên xem xét từng báo cáo và có thể gỡ bài khỏi thư viện chung hoặc xóa hẳn bài. Người báo cáo và
              người đăng bài đều nhận email thông báo kết quả; người đăng bài có thể phản hồi kèm bằng chứng quyền sử dụng.
              Bài đã bị gỡ do vi phạm không được đề nghị công khai lại.
            </p>
          </Section>

          <Section title="6. Kết quả do máy đọc">
            <p>
              Nốt nhạc chuyển từ file âm thanh và ảnh sheet do máy đọc nên có thể sai hoặc sót nốt. Hãy so với bản gốc và
              sửa trong trình chỉnh sửa trước khi luyện.
            </p>
          </Section>
        </article>
      </main>
      <AppFooter />
    </>
  );
}

function Section({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-3">
      <h2 className="font-display text-xl text-ink">{title}</h2>
      {children}
    </section>
  );
}

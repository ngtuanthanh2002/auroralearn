import {
  ArrowRight,
  Camera,
  FileMusic,
  GraduationCap,
  ListChecks,
  Music,
  Piano,
} from "lucide-react";
import Link from "next/link";
import { BeamedNotes, Headphones, Sparkle } from "@/components/genz/Instruments";
import { SectionTitle } from "@/components/genz/SectionTitle";
import { Faq, type FaqItem } from "@/components/home/Faq";
import { HomeHero } from "@/components/home/HomeHero";
import { InstrumentTabs, type InstrumentTab } from "@/components/home/InstrumentTabs";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { HeroPianoLoader } from "@/components/piano/HeroPianoLoader";
import { pageMetadata, SITE_NAME, SITE_URL } from "@/lib/seo";
import { ABOUT_AURORA, CONTACT, SOCIAL } from "@/lib/siteContact";

export const metadata = pageMetadata({
  title: "Aurora | Học piano bằng AI",
  description:
    "Luyện piano, đàn tranh, đàn nguyệt với AI chấm từng nốt, từng phách. Aurora nghe micro, nhận nốt từ đàn MIDI và nhìn bàn tay qua camera, chạy ngay trên trình duyệt. Học thử miễn phí.",
  path: "/",
});

/** Dữ liệu có cấu trúc (schema.org) để Google hiểu Aurora là gì: tổ chức, website, ứng dụng web học nhạc, FAQ. */
function homeJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: SITE_URL,
        logo: `${SITE_URL}/icon.svg`,
        description: ABOUT_AURORA,
        ...(CONTACT.email ? { email: CONTACT.email } : {}),
        ...(CONTACT.phone ? { telephone: CONTACT.phone } : {}),
        sameAs: SOCIAL.map((s) => s.href),
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: SITE_NAME,
        inLanguage: "vi",
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "WebApplication",
        name: "Aurora | Học piano bằng AI",
        url: SITE_URL,
        applicationCategory: "EducationalApplication",
        operatingSystem: "Web",
        inLanguage: "vi",
        offers: { "@type": "Offer", price: "0", priceCurrency: "VND", description: "Gói Free" },
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
}

/**
 * Trang chủ dựng theo nhịp của mẫu MelodyMentor (khách gửi 2026-10-22, số đo ở docs/19.09.26.md mục 20): hero toàn
 * khung chữ canh giữa, lưới tính năng icon tròn, dải navy kêu gọi, tab nhạc cụ, các bước, FAQ hai cột, footer bốn cột.
 *
 * Nguyên tắc nội dung (khách dặn "không ghi chung chung"):
 * - Chỉ nói việc sản phẩm làm được thật, bằng thuật ngữ âm nhạc (nốt, phách, ô nhịp, bản phối).
 * - Minh họa bằng ảnh chụp màn hình thật (`public/images/product/`), không dùng ảnh AI vẽ (khách chê 16.09).
 * - Không có dải số liệu, logo đối tác, giờ làm việc, đánh giá sao như mẫu vì chưa có dữ liệu thật; bổ sung khi khách
 *   gửi (docs/19.09.26.md mục 20.6).
 * - Ảnh hero: mẫu dùng ảnh nhạc cụ của Envato (không dùng lại được); tạm dùng ảnh màn hình luyện tập làm nền mờ,
 *   thay bằng ảnh thật của khách khi có.
 */

const CAPABILITIES = [
  {
    icon: Piano,
    title: "Piano ảo, mở tab là chơi",
    body: "Bàn phím 88 phím với mẫu âm dương cầm thật. Bấm chuột, chạm màn hình hoặc gõ bàn phím máy tính: hàng chữ là phím trắng, hàng số là phím đen, chữ in sẵn trên từng phím.",
  },
  {
    icon: Camera,
    title: "Camera soi từng ngón tay",
    body: "Trình duyệt nhận diện 21 điểm trên mỗi bàn tay, đọc ra ngón đang bấm để đối chiếu với ngón được đề xuất. Hình ảnh xử lý ngay trên máy bạn, không gửi về máy chủ.",
  },
  {
    icon: Music,
    title: "Đàn tranh, đàn nguyệt cũng có",
    body: "Đàn tranh 16 hoặc 17 dây lên theo thang ngũ cung, chỉnh được từng dây; đàn nguyệt 2 dây 11 phím với các kiểu lên dây Bắc, Oán, Tố Lan. Tiếng đàn tranh là mẫu thu thật.",
  },
  {
    icon: FileMusic,
    title: "Bài nào cũng nhập được",
    body: "File MIDI và MusicXML đọc chính xác từng nốt. Bản thu MP3, WAV và ảnh sheet do máy đọc rồi soạn thành ba bản phối dễ, vừa, khó; bạn rà lại trong trình chỉnh sửa.",
  },
  {
    icon: ListChecks,
    title: "Chấm từng nốt, không nể nang",
    body: "Mỗi nốt được đối chiếu cao độ và thời điểm, độ lệch nhịp tính bằng mili giây. Sau mỗi lượt, các ô nhịp sai nhiều được liệt kê để luyện riêng ở tốc độ chậm hơn.",
  },
  {
    icon: GraduationCap,
    title: "Lớp học cho trung tâm",
    body: "Giáo viên tạo lớp, phát mã vào lớp 6 ký tự, giao bài kèm yêu cầu độ khó, tay, tốc độ, điểm cần đạt. Học sinh luyện ở nhà, hệ thống tự ghi nhận, không cần nộp bài.",
  },
];

const INSTRUMENT_TABS: InstrumentTab[] = [
  {
    id: "piano",
    label: "Piano",
    title: "Học bài với nốt rơi, chấm từng nốt và từng phách",
    body: "Nốt rơi theo lưới phách, phím cần bấm sáng lên trước khi nốt chạm vạch. Chế độ Chờ nốt cho người mới (bài đứng yên tới khi bấm đúng) và chế độ Chấm điểm theo nhịp có đếm vào.",
    points: [
      "Ba bản phối dễ, vừa, khó cho cùng một bài",
      "Tách tay trái, tay phải; tay còn lại máy chơi hộ",
      "Kéo tốc độ 50-120%, lặp từng ô nhịp, máy đếm nhịp",
      "Bản nhạc hai khuông chạy theo bài, nghe mẫu cả bài",
    ],
    image: "/images/product/learn.jpg",
    alt: "Màn hình luyện tập piano của Aurora: nốt rơi theo phách và bàn phím bên dưới",
    href: "/library",
    cta: "Chọn bài để luyện",
  },
  {
    id: "dan-tranh",
    label: "Đàn tranh",
    title: "Đàn tranh 17 dây, gảy trên màn hình hoặc nghe qua micro",
    body: "Mỗi dây là một làn nốt rơi. Chọn 16 hoặc 17 dây, cách quy cao độ theo miền Nam (Sol La Đô Rê Mi) hoặc miền Bắc (Đô Rê Fa Sol La), chỉnh từng dây và lưu lại trên máy bạn.",
    points: [
      "Tiếng đàn là mẫu thu thật (bộ mẫu từ Si 1 tới Si 4)",
      "Nốt không có trên dây hiện làn nhấn (kỹ thuật tay trái)",
      "Gảy bằng chuột, cảm ứng, bàn phím máy tính hoặc micro",
      "Chấm nốt đúng sai như piano; camera chế độ Trên không",
    ],
    image: "/images/product/dan-tranh.jpg",
    alt: "Đàn tranh ảo của Aurora với các dây nằm ngang và làn nốt",
    href: "/play",
    cta: "Thử đàn tranh",
  },
  {
    id: "dan-nguyet",
    label: "Đàn nguyệt",
    title: "Đàn nguyệt 2 dây, 11 phím, ba kiểu lên dây",
    body: "Sơ đồ cần đàn với từng phím; chọn dây Bắc (quãng 5), dây Oán hay dây Tố Lan. Nốt được nhắc sẽ sáng đúng trên dây và phím để bạn biết đặt tay ở đâu.",
    points: [
      "Chọn kiểu lên dây, chỉnh cao độ từng dây",
      "Nốt cần bấm sáng trên sơ đồ phím",
      "Tiếng đàn hiện là âm tổng hợp, sẽ thay bằng mẫu thu khi có",
      "Nhận xét rung, nhấn qua micro (chỉ tham khảo, chưa chấm)",
    ],
    image: "/images/product/dan-nguyet.jpg",
    alt: "Đàn nguyệt ảo của Aurora với sơ đồ hai dây và các phím",
    href: "/play",
    cta: "Thử đàn nguyệt",
  },
  {
    id: "camera",
    label: "Camera",
    title: "Camera nhìn bàn tay, nhắc ngón và nhận xét tư thế",
    body: "Chế độ Trên không: giơ tay trước webcam, đưa đầu ngón qua vạch nhấn là ra nốt, không cần đàn thật. Chế độ Đàn thật: đàn MIDI hoặc micro báo nốt, camera chỉ ra ngón nào đang bấm.",
    points: [
      "Phím cần nhấn và số ngón vẽ thẳng lên video",
      "Nhắc khi ngón bấm khác ngón gợi ý trong bản nhạc",
      "Chọn ngón dùng để nhấn, tay trái bấm hợp âm một chạm",
      "Chạy ngay trên máy bạn, không truyền hình ảnh đi đâu",
    ],
    image: "/images/product/camera.jpg",
    alt: "Khung camera của Aurora đang nhận diện hai bàn tay với vạch nhấn và nhãn nốt",
    href: "/play",
    cta: "Mở trang chơi tự do",
  },
];

const STEPS = [
  { n: "01", title: "Chọn bài bạn mê", body: "Lấy bài trong thư viện, nhập file MIDI hoặc MusicXML, dán ảnh sheet, hoặc gửi bản thu để máy chép lại." },
  { n: "02", title: "Luyện chậm từng đoạn", body: "Bắt đầu ở chế độ Chờ nốt, giảm tốc độ, lặp từng ô nhịp cho tới khi thuần thục rồi mới chuyển sang Chấm điểm." },
  { n: "03", title: "Soi lỗi, sửa, lên tay", body: "Đọc bảng lỗi sau mỗi lượt, luyện lại các ô nhịp yếu, tăng dần tốc độ về mức đúng của bản nhạc. Buổi tập lưu vào trang Tiến độ." },
];

const FAQ: FaqItem[] = [
  {
    q: "Tôi không có đàn, dùng được không?",
    a: "Được. Bạn chơi bằng chuột, cảm ứng, bàn phím máy tính (chữ in sẵn trên phím) hoặc giơ tay trước webcam ở chế độ Trên không. Đàn MIDI và micro là tùy chọn cho người đã có đàn thật.",
  },
  {
    q: "Camera cần gì và có gửi hình ảnh đi đâu không?",
    a: "Cần webcam và trình duyệt Chrome trên máy tính. Hình ảnh được xử lý ngay trên máy bạn, không gửi về máy chủ. Nên để đèn chiếu từ phía trước, đưa trọn bàn tay vào khung và lau ống kính nếu ảnh mờ.",
  },
  {
    q: "Chấm điểm chính xác tới đâu?",
    a: "Nốt từ đàn MIDI và bàn phím máy tính được chấm chính xác cao độ và thời điểm. Micro chỉ nhận một nốt tại một thời điểm. Chế độ camera Trên không dùng để làm quen, không dùng để chấm điểm nghiêm túc.",
  },
  {
    q: "Thêm bài từ bản thu hoặc ảnh sheet có đúng không?",
    a: "File MIDI và MusicXML đọc đúng từng nốt. Bản thu và ảnh sheet do máy đọc nên có sai sót, mất vài phút xử lý; đọc xong bạn nên mở trang Sửa bài rà lại rồi mới luyện. Khi nhập ảnh sheet nhớ chọn đúng bộ khóa.",
  },
  {
    q: "Gói Free gồm những gì?",
    a: "Piano ảo, đàn tranh, đàn nguyệt, camera nhận ngón tay, chấm nốt và nhịp, theo dõi tiến độ đều dùng miễn phí. Gói trả phí mở rộng số lượt máy đọc bản thu, ảnh sheet và dung lượng thư viện riêng. Chi tiết ở trang Bảng giá.",
  },
  {
    q: "Thanh toán thế nào, có tự động trừ tiền không?",
    a: "Thanh toán qua PayOS bằng chuyển khoản hoặc quét mã QR, gói kích hoạt ngay khi nhận tiền. Hết hạn thì bạn chủ động mua tiếp, hệ thống không tự trừ tiền; gia hạn sớm được cộng dồn thời gian còn lại.",
  },
  {
    q: "Bài tôi tự sáng tác tải lên thuộc về ai?",
    a: "Vẫn thuộc về bạn. Aurora chỉ dùng bài để phục vụ chính bạn, cam kết không bán, không cấp cho bên khác, không dùng huấn luyện AI, không đưa vào bài mẫu hay quảng cáo. Xem mục Quyền của bạn trong Điều khoản sử dụng.",
  },
  {
    q: "Trung tâm âm nhạc dùng Aurora ra sao?",
    a: "Gói Education dành cho trung tâm âm nhạc, tính theo tháng và ký hợp đồng trực tiếp với Aurora. Giáo viên của trung tâm tạo lớp, phát mã vào lớp 6 ký tự và giao bài kèm yêu cầu; học sinh luyện ở nhà, mỗi buổi tập tự đối chiếu với bài được giao nên không cần nộp bài, giáo viên xem bảng theo dõi.",
  },
];

export default function Home() {
  return (
    <>
      <AppHeader overlay />
      <main className="flex-1" data-snap-page>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd()).replace(/</g, "\\u003c") }} />
        <HomeHero />

        {/* Bàn phím chơi thử: đặc trưng sản phẩm */}
        <section id="thu-ngay" className="relative overflow-hidden border-b-2 border-brand bg-grape-soft">
          <div aria-hidden className="absolute -left-16 top-16 size-40 rounded-full border-2 border-brand bg-sun" />
          <div aria-hidden className="absolute -right-10 bottom-20 hidden h-16 w-48 rotate-[-12deg] rounded-full border-2 border-brand bg-pink md:block" />
          <div className="relative mx-auto max-w-7xl px-5 py-24 md:py-32 lg:py-12">
            <SectionTitle
              kicker="Thử ngay"
              title="Gõ thử"
              accent="vài phím"
              after="đi nè"
              sub="Bấm chuột, chạm màn hình hoặc gõ bàn phím máy tính: phím trắng là hàng chữ Q W E R..., phím đen là hàng số (chữ in sẵn trên từng phím). Bật loa để nghe mẫu âm dương cầm."
            />
            <div data-reveal="zoom-in" className="card relative mt-12 px-4 pb-6 pt-4 md:px-8">
              <div aria-hidden className="pointer-events-none absolute -right-6 -top-10 hidden w-20 rotate-12 lg:block">
                <div className="bob [--bob-dur:6s]">
                  <Headphones className="h-auto w-full" />
                </div>
              </div>
              <HeroPianoLoader />
            </div>
            <p className="mt-8 text-center">
              <Link href="/play" className="group inline-flex items-center gap-2 text-sm font-bold text-brand">
                Mở trang chơi tự do, thử đàn tranh hoặc đàn nguyệt
                <ArrowRight className="size-4 transition group-hover:translate-x-1" aria-hidden />
              </Link>
            </p>
          </div>
        </section>

        {/* Lưới tính năng dạng thẻ (bento) */}
        <section className="mx-auto max-w-7xl px-5 py-24 md:py-32 lg:py-12">
          <SectionTitle kicker="Aurora làm được gì" title="6 tính năng Aurora giúp bạn" accent="“nâng trình”" />
          {/* Màn lớn: biểu tượng đứng cạnh tiêu đề thẻ để cả khối vừa một màn hình khi cuộn theo khối */}
          <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:mt-10 lg:grid-cols-3">
            {CAPABILITIES.map((c, i) => (
              <li
                key={c.title}
                className={`card lift group relative overflow-hidden p-7 lg:p-6 ${["bg-white", "bg-sun-soft", "bg-white", "bg-pink-soft", "bg-white", "bg-mint-soft"][i % 6]} ${i % 2 ? "md:rotate-[0.6deg]" : "md:rotate-[-0.6deg]"}`}
                data-reveal="fade-up"
                data-reveal-delay={String(100 + (i % 3) * 100)}
              >
                <div className="relative lg:flex lg:items-center lg:gap-4">
                  <span className={`icon-circle relative shrink-0 ${["", "icon-flame", "icon-pink", "icon-sun", "icon-grape", ""][i % 6]}`}>
                    <c.icon className="size-6" aria-hidden />
                  </span>
                  <h3 className="mt-6 font-display text-xl font-bold leading-snug text-ink lg:mt-0">{c.title}</h3>
                </div>
                <p className="relative mt-3 text-sm leading-[1.75] text-ink-muted lg:mt-4">{c.body}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Dải navy kêu gọi: gói cước */}
        <section className="relative isolate overflow-hidden bg-stage text-white">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="blob -left-40 -top-40 size-[40rem] [--blob:rgba(47,75,216,0.35)]" />
            <div className="blob -bottom-48 -right-32 size-[36rem] [--blob:rgba(255,122,26,0.16)]" />
            <div className="bg-grid-dark absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
          </div>
          <div className="mx-auto grid max-w-7xl gap-x-14 gap-y-10 px-5 py-24 md:py-32 lg:py-12 lg:grid-cols-[1.15fr_1fr] lg:items-center">
            <div>
              <SectionTitle
                dark
                align="left"
                kicker="Gói cước rõ ràng"
                title="Học thử free, trả phí khi muốn"
                accent="học bài của riêng bạn"
              />
              <p className="mt-6 max-w-xl leading-[1.8] text-white/75" data-reveal="fade-up" data-reveal-delay="200">
                Gói Free để làm quen nốt nhạc, hợp âm và luyện với bài có sẵn trong thư viện. Premium và Pay-per-song cho máy
                phân tích bài hát của bạn bằng AI. Trung tâm âm nhạc ký gói Education theo tháng.
              </p>
              <div className="mt-9 flex flex-wrap gap-3" data-reveal="fade-up" data-reveal-delay="300">
                <Link href="/pricing" className="btn-pill btn-mint px-6 py-3">
                  Xem bảng giá
                </Link>
                <Link href="/login?tab=register" className="btn-pill btn-outline-light px-6 py-3">
                  Tạo tài khoản miễn phí
                </Link>
              </div>
            </div>
            <ul className="grid gap-3 text-sm">
              {[
                ["Free", "Bài có sẵn trong thư viện, 10 lượt hỏi trợ lý dùng thử"],
                ["Premium", "1, 6 hoặc 12 tháng, phân tích bài hát của bạn bằng AI"],
                ["Pay-per-song", "2 bài trong 1 tháng"],
                ["Education", "Cho trung tâm âm nhạc: lớp học, giao bài, theo dõi học sinh"],
              ].map(([k, v], i) => (
                <li
                  key={k}
                  data-reveal="fade-right"
                  data-reveal-delay={String(200 + i * 100)}
                  className="flex items-center gap-5 rounded-2xl border-2 border-white/25 bg-white/[0.05] px-4 py-4 transition-colors hover:border-white/60 hover:bg-white/[0.09]"
                >
                  <span className={`sticker w-32 shrink-0 justify-center text-sm ${["bg-mint", "bg-sun", "bg-pink", "bg-flame"][i % 4]}`}>{k}</span>
                  <span className="leading-relaxed text-white/80">{v}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Tab nhạc cụ */}
        <section className="relative overflow-hidden border-y-2 border-brand bg-sun-soft">
          <div aria-hidden className="bg-grid-light absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
          <div className="relative mx-auto max-w-7xl px-5 py-24 md:py-32 lg:py-12">
            <SectionTitle kicker="Nhạc cụ và cách chơi" title="Chọn nhạc cụ," accent="xem Aurora dạy" flame />
            <div className="mt-12 lg:mt-8" data-reveal="fade-up" data-reveal-delay="200">
              <InstrumentTabs tabs={INSTRUMENT_TABS} />
            </div>
          </div>
        </section>

        {/* Quy trình 3 bước. Nền mint nhạt (user 2026-12-01: nền cam đặc "hơi nổi, chưa đồng bộ với web"). */}
        <section className="relative isolate overflow-hidden bg-mint-soft text-brand">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute -right-16 -top-20 size-64 rounded-full border-2 border-brand bg-sun" />
            <div className="absolute -bottom-10 left-[20%] h-20 w-56 rotate-[10deg] rounded-full border-2 border-brand bg-pink" />
          </div>
          <div aria-hidden className="pointer-events-none absolute bottom-10 left-[6%] hidden w-16 -rotate-12 opacity-80 lg:block">
            <div className="bob [--bob-dur:6.5s]">
              <BeamedNotes className="h-auto w-full" />
            </div>
          </div>
          <div className="mx-auto max-w-7xl px-5 py-24 md:py-32 lg:py-12">
            <SectionTitle kicker="Quy trình" title="Một buổi tập" accent="diễn ra thế nào" />
            <ol className="mt-16 grid gap-6 md:grid-cols-3 lg:mt-10">
              {STEPS.map((s, i) => (
                <li
                  key={s.n}
                  className={`card lift group relative p-7 ${i === 1 ? "md:rotate-[1deg]" : "md:rotate-[-1deg]"}`}
                  data-reveal="fade-up"
                  data-reveal-delay={String(100 + i * 100)}
                >
                  <span className={`sticker rotate-[-4deg] px-3 py-1 font-display text-2xl ${["bg-mint", "bg-sun", "bg-pink"][i % 3]}`}>{s.n}</span>
                  <h3 className="mt-6 font-display text-xl font-extrabold text-ink">{s.title}</h3>
                  <p className="mt-3 text-sm leading-[1.75] text-ink-muted">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Câu hỏi thường gặp */}
        <section className="mx-auto max-w-7xl px-5 py-24 md:py-32 lg:py-12">
          <SectionTitle kicker="Câu hỏi thường gặp" title="Những câu" accent="hay được hỏi" />
          <div className="mt-12 lg:mt-8">
            <Faq items={FAQ} />
          </div>
          <p className="mt-10 flex flex-wrap items-center justify-center lg:mt-6 gap-x-2 gap-y-1 text-center text-sm text-ink-muted">
            <Sparkle className="size-4 text-flame" />
            Chưa thấy câu trả lời? Bấm linh vật ở góc màn hình để hỏi trợ lý, hoặc
            <Link href="/play" className="font-bold text-brand underline-offset-2 hover:underline">
              chơi thử ngay không cần đăng nhập
            </Link>
            .
          </p>
        </section>
      </main>
      <AppFooter />
    </>
  );
}

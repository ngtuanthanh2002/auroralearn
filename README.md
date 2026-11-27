# Aurora · Học cơ bản

Trang **/co-ban** của Aurora làm lại theo phong cách GenZ: tông xanh/trắng hiện đại, nhạc cụ bay lơ lửng kéo thả được, chữ chạy, aurora gradient và piano ảo chơi được thật.

> Bản này chỉ có trang `/co-ban`. Trang chủ `/` tự chuyển về `/co-ban`. Các link khác ở header/footer (Chơi tự do, Thư viện bài, Đăng nhập…) vẫn hiển thị nhưng bấm vào sẽ không đi đâu.

## Tính năng

- **Hero**: 10 nhạc cụ SVG vẽ tay (tai nghe, guitar, trống, đĩa than, cassette, synth, máy gõ nhịp, micro, maracas, nốt nhạc): bay lơ lửng, lệch theo chuột và theo cuộn trang, **kéo thả được**. Tiêu đề chữ lớn kiểu editorial, hai dải băng chữ chạy chéo.
- **Lộ trình**: bản đồ 7 level có vòng tiến độ, trạng thái Đang học / Đã xong / Đang khóa, viền gradient xoay cho bài đang học; trên điện thoại vuốt ngang.
- **Các bài (Lý thuyết)**: từng bước mở dạng accordion, khung minh họa đổi mượt theo bước: bàn phím, **khuông nhạc vẽ bằng SVG** (khóa Sol/Fa, dấu thăng, nốt tròn/trắng/đen/móc đơn, vạch nhịp), bàn tay đánh số ngón. Nút **Nghe thử** phát và tô sáng từng nốt.
- **Thực hành**: piano 37 phím (C3–C6) với tiếng **Salamander Grand Piano**; chơi bằng chuột (vuốt được), cảm ứng, bàn phím máy tính (Q…] và A…;, phím đen là hàng số hoặc Shift) hoặc **đàn MIDI** (Web MIDI). Có 4 kiểu bài: chuỗi nốt, hợp âm (C, Dm, Em, F, G, Am, tay trái/phải), gõ nhịp với máy đếm 80 BPM, và câu đố nghe nốt. Khi qua bài có pháo giấy nốt nhạc và hợp âm "level up".
- **Tập với camera**: bật webcam (lật gương) để tự soi tư thế tay. Hình ảnh chỉ hiển thị trong trình duyệt, không ghi lại và không gửi đi đâu.
- Tiến độ lưu trong `localStorage` của trình duyệt; xong bài trước mới mở bài sau.
- Tôn trọng cài đặt "Giảm chuyển động" (prefers-reduced-motion) của hệ điều hành.

## Công nghệ

Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, [Motion](https://motion.dev) cho animation, lucide-react cho icon. Âm thanh dùng Web Audio API trực tiếp (không cần Tone.js).

## Chạy trên máy

```bash
npm install
npm run dev        # http://localhost:3000/co-ban
npm run build      # build production
npm run start      # chạy bản production
npm run lint
npm run typecheck
```

Yêu cầu Node.js 20.9 trở lên.

## Deploy lên Vercel

**Cách 1: qua GitHub (khuyên dùng)**

1. Đẩy thư mục này lên một repo GitHub.
2. Vào [vercel.com/new](https://vercel.com/new) → Import repo vừa tạo.
3. Framework Preset: **Next.js** (Vercel tự nhận). Không cần biến môi trường nào.
4. Bấm **Deploy**. Mỗi lần push lên nhánh chính, Vercel tự build lại.

**Cách 2: Vercel CLI**

```bash
npm i -g vercel
vercel          # bản preview
vercel --prod   # bản chính thức
```

Để gắn tên miền `auroralearn.id.vn`: Vercel → Project → Settings → Domains → Add.

## Cấu trúc thư mục

```
src/
  app/
    layout.tsx            # font, metadata, Header + Footer
    globals.css           # design tokens (Tailwind v4 @theme), keyframes, style phím đàn
    icon.svg
    co-ban/
      page.tsx            # route /co-ban (static)
      CoBanPage.tsx       # state: bài hiện tại, bước, tiến độ
  components/
    layout/               # Header, Footer, Logo, NavLink
    hero/                 # CoBanHero, FloatingInstruments
    instruments/          # bộ nhạc cụ SVG
    roadmap/              # LessonRoadmap (Lộ trình)
    lesson/               # LessonTheory + figures (Keyboard, Staff, Hand)
    practice/             # PracticeStage, PianoKeyboard, CameraPanel, Confetti, usePianoInput
    ui/motion.tsx         # Reveal, SplitWords, Marquee, Magnetic
  lib/
    lessons.ts            # nội dung 7 level (sửa nội dung ở đây)
    audio.ts              # engine piano (sampler + metronome)
    keymap.ts             # map bàn phím máy tính → phím đàn
    notes.ts, progress.ts, nav.ts
public/audio/piano/       # 15 sample Salamander (~1 MB)
```

**Sửa nội dung bài học**: toàn bộ chữ, bước, bài tập, câu đố nằm trong `src/lib/lessons.ts`.
**Sửa màu**: các biến `--color-*` trong `@theme` ở `src/app/globals.css`.

## Giấy phép tài nguyên

- Âm thanh piano: Salamander Grand Piano, Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
- Ký hiệu nhạc: font Noto Music (SIL Open Font License).
- Font chữ: Be Vietnam Pro, Plus Jakarta Sans, Playfair Display (SIL OFL), tự host qua `next/font`.

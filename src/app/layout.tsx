import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Noto_Music, Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import { Providers } from "@/components/layout/Providers";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600"],
  style: ["italic"],
  variable: "--font-playfair",
  display: "swap",
});

const notoMusic = Noto_Music({
  subsets: ["music"],
  weight: "400",
  variable: "--font-noto-music",
  display: "block",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL("https://auroralearn.id.vn"),
  title: {
    default: "Học cơ bản · Aurora",
    template: "%s · Aurora",
  },
  description:
    "Học piano từ con số 0 qua 7 level: tên nốt, số ngón tay, tay trái, phím đen, hợp âm, nhịp và bài hát đầu tiên. Chấm điểm tức thì, chơi bằng chuột, cảm ứng, bàn phím hoặc đàn MIDI.",
  openGraph: {
    title: "Học cơ bản · Aurora",
    description: "Học piano theo vibe của bạn: 7 level, piano ảo xịn, chấm điểm tức thì.",
    locale: "vi_VN",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b1236",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="vi"
      className={`${beVietnam.variable} ${jakarta.variable} ${playfair.variable} ${notoMusic.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#bai-hoc"
          className="sr-only z-100 rounded-full bg-mint px-4 py-2 font-semibold text-brand focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Bỏ qua, vào bài học
        </a>
        <Providers>
          <Header />
          <main className="flex flex-1 flex-col">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}

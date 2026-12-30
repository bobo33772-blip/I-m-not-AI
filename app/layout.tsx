import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/Providers";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@fontsource/gaegu/700.css";
import { hand, sans } from "./fonts";
import "./globals.css";

const title = "내 AI임다";
const description = "인공지능은 없습니다. 상자 안에서 사람이 답합니다.";

// 링크 미리보기 그림은 app/opengraph-image.png다. 주소는 Vercel에서 자동으로 붙는다.
export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, siteName: title, locale: "ko_KR", type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = {
  themeColor: "#dfe7ea",
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${sans.variable} ${hand.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

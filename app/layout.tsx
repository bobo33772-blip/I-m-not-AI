import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/Providers";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@fontsource/gaegu/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "내 AI임다",
  description: "인공지능은 없습니다. 상자 안에서 사람이 답합니다.",
};

export const viewport: Viewport = {
  themeColor: "#dfe7ea",
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

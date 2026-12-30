import localFont from "next/font/local";

/**
 * 화면 글자와 자주 쓰는 한글을 합친 글꼴. scripts/fonts.py가 만든다.
 * 이름은 globals.css와 lib/card.ts에서 그대로 쓴다. Next.js가 붙이는 이름은 배포마다 바뀔 수 있다.
 */
export const sans = localFont({
  src: "./fonts/sans.woff2",
  weight: "400 700",
  variable: "--font-sans",
  adjustFontFallback: false,
  declarations: [{ prop: "font-family", value: "NaeAI Sans" }],
});

export const hand = localFont({
  src: "./fonts/hand.woff2",
  weight: "700",
  variable: "--font-hand",
  adjustFontFallback: false,
  declarations: [{ prop: "font-family", value: "NaeAI Hand" }],
});

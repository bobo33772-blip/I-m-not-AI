import type { NextConfig } from "next";

const convex = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
const development = process.env.NODE_ENV === "development";
const turnstile = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? "https://challenges.cloudflare.com" : "";

// 처리방침에 연락처가 없으면 공개할 수 없다. 저장소가 공개라서 이메일은 배포 설정에만 둔다.
if (process.env.VERCEL_ENV === "production" && !process.env.NEXT_PUBLIC_CONTACT_EMAIL) {
  throw new Error("NEXT_PUBLIC_CONTACT_EMAIL이 없습니다. README의 배포하기를 보세요.");
}

/**
 * 이 사이트가 불러오고 연결할 수 있는 곳. 화면을 모두 미리 만들어 두므로 nonce를 쓰지 않는다.
 * 그래서 script-src에 unsafe-inline이 남는다. 사용자가 쓴 글은 React가 글자로만 넣는다.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${turnstile} ${development ? "'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  `connect-src 'self' ${convex} ${convex.replace(/^http/, "ws")} ${turnstile} ${development ? "ws:" : ""}`,
  `frame-src ${turnstile || "'none'"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
]
  .map((rule) => rule.replace(/\s+/g, " ").trim())
  .join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
};

export default nextConfig;

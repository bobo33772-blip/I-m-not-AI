/** Cloudflare Turnstile. 사이트 키가 없으면 봇 확인을 하지 않는다. 서버 쪽은 convex/model/turnstile.ts다. */

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;

type Options = {
  sitekey: string;
  action: string;
  language: string;
  appearance: "interaction-only";
  size: "flexible" | "compact";
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => boolean;
};
type Turnstile = { render: (box: HTMLElement, options: Options) => string; remove: (id: string) => void };

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;

/** 위젯 코드는 첫 안내에서 필요할 때만 받는다. 못 받았으면 다음에 다시 해 본다. */
export function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("없음")));
    script.onerror = () => reject(new Error("받지 못함"));
    document.head.append(script);
  }).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

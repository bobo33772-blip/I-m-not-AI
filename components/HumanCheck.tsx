"use client";

import { useEffect, useRef } from "react";
import { loadTurnstile, TURNSTILE_SITE_KEY } from "@/lib/turnstile";

/** null은 아직 확인하는 중, "failed"는 위젯을 쓸 수 없다는 뜻이다. */
export type Proof = { token: string } | "failed" | null;

/**
 * 사람인지 확인하는 Cloudflare 위젯. 대개는 아무것도 보이지 않고 끝나고, 의심스러울 때만 칸이 나온다.
 * 값은 한 번만 쓸 수 있다. 다시 받으려면 key를 바꿔 새로 그린다.
 */
export function HumanCheck({ onProof }: { onProof: (proof: Proof) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const report = useRef(onProof);
  useEffect(() => {
    report.current = onProof;
  });

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    const sitekey = TURNSTILE_SITE_KEY;
    let remove: (() => void) | null = null;
    let gone = false;
    loadTurnstile().then(
      (turnstile) => {
        if (gone || !box.current) return;
        const id = turnstile.render(box.current, {
          sitekey,
          action: "start",
          language: "ko",
          appearance: "interaction-only",
          size: box.current.clientWidth < 300 ? "compact" : "flexible",
          callback: (token) => report.current({ token }),
          "expired-callback": () => report.current(null),
          "error-callback": () => {
            report.current("failed");
            return true;
          },
        });
        remove = () => turnstile.remove(id);
      },
      () => !gone && report.current("failed"),
    );
    return () => {
      gone = true;
      remove?.();
    };
  }, []);

  return <div ref={box} />;
}

"use client";

import { useAction } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { withRetry } from "./retry";
import { createSession } from "./session";

/** 첫 안내를 보여 줄지 정하고, 시작하기를 누르면 회원을 만든다. */
export function useStart(session: string | null | undefined, state: object | null | undefined) {
  const startMember = useAction(api.members.start);
  const [starting, setStarting] = useState(false);
  return {
    // 세션을 만들고 회원이 생기기까지 상태가 두 번 바뀐다. 그동안 안내 창을 닫지 않는다.
    needsWelcome: !state && (session === null || state === null || starting),
    /** proof는 봇 확인 값이다. 한 번만 쓸 수 있어서, 있으면 다시 보내지 않는다. */
    start: async (proof?: string) => {
      setStarting(true);
      try {
        const session = createSession();
        return await withRetry(
          () => startMember({ session, ageConfirmed: true, proof }),
          proof ? 1 : undefined,
        );
      } finally {
        setStarting(false);
      }
    },
  };
}

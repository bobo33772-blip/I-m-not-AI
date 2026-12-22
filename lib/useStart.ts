"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { withRetry } from "./retry";
import { createSession } from "./session";

/** 첫 안내를 보여 줄지 정하고, 시작하기를 누르면 회원을 만든다. */
export function useStart(session: string | null | undefined, state: object | null | undefined) {
  const startMember = useMutation(api.members.start);
  const [starting, setStarting] = useState(false);
  return {
    // 세션을 만들고 회원이 생기기까지 상태가 두 번 바뀐다. 그동안 안내 창을 닫지 않는다.
    needsWelcome: !state && (session === null || state === null || starting),
    start: async () => {
      setStarting(true);
      try {
        const session = createSession();
        return await withRetry(() => startMember({ session, ageConfirmed: true }));
      } finally {
        setStarting(false);
      }
    },
  };
}

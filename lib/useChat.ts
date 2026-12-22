"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { createSession, useSession } from "./session";

export type ChatQuestion = NonNullable<FunctionReturnType<typeof api.chat.state>>["questions"][number];

export function useChat() {
  const session = useSession();
  const state = useQuery(api.chat.state, session ? { session } : "skip");
  const startMember = useMutation(api.members.start);
  const askMutation = useMutation(api.chat.ask);
  const cancelMutation = useMutation(api.chat.cancel);
  const [starting, setStarting] = useState(false);

  return {
    ready: session === null || state !== undefined,
    onboarded: Boolean(state),
    // 세션을 만들고 회원이 생기기까지 상태가 두 번 바뀐다. 그동안 안내 창을 닫지 않는다.
    needsWelcome: !state && (session === null || state === null || starting),
    credits: state?.credits ?? 0,
    questions: state?.questions ?? [],
    start: async () => {
      setStarting(true);
      try {
        await startMember({ session: createSession(), ageConfirmed: true });
      } finally {
        setStarting(false);
      }
    },
    ask: (text: string, piiConfirmed: boolean) => {
      if (!session) throw new Error("먼저 시작하기를 눌러 주세요.");
      return askMutation({ session, text, piiConfirmed });
    },
    cancel: async (questionId: Id<"questions">) => {
      if (session) await cancelMutation({ session, questionId });
    },
  };
}

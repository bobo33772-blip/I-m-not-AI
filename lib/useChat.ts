"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { withRetry } from "./retry";
import type { ReportReason } from "./rules";
import { useSession } from "./session";
import { useStart } from "./useStart";

export type ChatQuestion = NonNullable<FunctionReturnType<typeof api.chat.state>>["questions"][number];

export function useChat() {
  const session = useSession();
  const state = useQuery(api.chat.state, session ? { session } : "skip");
  const askMutation = useMutation(api.chat.ask);
  const cancelMutation = useMutation(api.chat.cancel);
  const reportMutation = useMutation(api.chat.reportAnswer);
  const laughMutation = useMutation(api.chat.laugh);
  const { needsWelcome, start } = useStart(session, state);

  return {
    ready: session === null || state !== undefined,
    onboarded: Boolean(state),
    needsWelcome,
    start,
    credits: state?.credits ?? 0,
    questions: state?.questions ?? [],
    ask: (text: string, piiConfirmed: boolean) => {
      if (!session) throw new Error("먼저 시작하기를 눌러 주세요.");
      return withRetry(() => askMutation({ session, text, piiConfirmed }));
    },
    cancel: async (questionId: Id<"questions">) => {
      if (session) await cancelMutation({ session, questionId });
    },
    laugh: async (questionId: Id<"questions">) => {
      if (session) await withRetry(() => laughMutation({ session, questionId }));
    },
    report: async (questionId: Id<"questions">, reason: ReportReason) => {
      if (session) await reportMutation({ session, questionId, reason });
    },
  };
}

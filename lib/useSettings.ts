"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Model } from "./model";
import { withRetry } from "./retry";
import { forgetSession, useSession } from "./session";
import { useStart } from "./useStart";

export function useSettings() {
  const session = useSession();
  const me = useQuery(api.members.me, session ? { session } : "skip");
  const { needsWelcome, start } = useStart(session, me);
  const saveModel = useMutation(api.work.saveModel);
  const createCode = useMutation(api.transfer.create);
  const redeemCode = useMutation(api.transfer.redeem);
  const disconnect = useMutation(api.transfer.disconnectLater);
  const leave = useMutation(api.transfer.leave);
  const erase = useMutation(api.members.erase);

  const need = () => {
    if (!session) throw new Error("먼저 시작하기를 눌러 주세요.");
    return session;
  };
  return {
    me,
    needsWelcome,
    start,
    saveModel: (model: Model) => saveModel({ session: need(), model }),
    createCode: () => createCode({ session: need() }),
    redeemCode: (code: string) => redeemCode({ session: need(), code }),
    disconnectLater: () => disconnect({ session: need() }),
    leave: async () => {
      await leave({ session: need() });
      forgetSession();
    },
    eraseAll: async () => {
      await withRetry(() => erase({ session: need() }));
      forgetSession();
    },
  };
}

export type Settings = ReturnType<typeof useSettings>;

"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Model } from "./model";
import { useSession } from "./session";
import { useStart } from "./useStart";

export function useSettings() {
  const session = useSession();
  const me = useQuery(api.members.me, session ? { session } : "skip");
  const { needsWelcome, start } = useStart(session, me);
  const saveModel = useMutation(api.work.saveModel);
  const createCode = useMutation(api.transfer.create);
  const redeemCode = useMutation(api.transfer.redeem);
  const disconnect = useMutation(api.transfer.disconnectOthers);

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
    disconnectOthers: () => disconnect({ session: need() }),
  };
}

export type Settings = ReturnType<typeof useSettings>;

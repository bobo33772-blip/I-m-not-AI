import { v } from "convex/values";
import { INITIAL_CREDITS } from "../lib/rules";
import { mutation } from "./_generated/server";
import { mayJoin } from "./model/limits";
import { findMember, hashToken } from "./model/session";

/** 첫 안내에서 만 14세 이상을 확인하고 시작한다. 여러 번 불러도 크레딧은 한 번만 준다. */
export const start = mutation({
  args: { session: v.string(), ageConfirmed: v.literal(true) },
  returns: v.union(v.literal("ok"), v.literal("busy")),
  handler: async (ctx, { session }) => {
    if (await findMember(ctx, session)) return "ok";
    if (!(await mayJoin(ctx))) return "busy";
    const memberId = await ctx.db.insert("members", {
      credits: INITIAL_CREDITS,
      ageConfirmedAt: Date.now(),
    });
    await ctx.db.insert("sessions", { tokenHash: await hashToken(session), memberId });
    await ctx.db.insert("creditLedger", {
      memberId,
      questionId: null,
      delta: INITIAL_CREDITS,
      reason: "welcome",
    });
    return "ok";
  },
});

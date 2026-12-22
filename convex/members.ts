import { v } from "convex/values";
import { INITIAL_CREDITS } from "../lib/rules";
import { mutation, query } from "./_generated/server";
import { mayJoin } from "./model/limits";
import { findMember, hashToken } from "./model/session";
import { model } from "./schema";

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

/** 설정 화면에 필요한 것. 아직 시작하지 않았으면 null이다. */
export const me = query({
  args: { session: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      credits: v.number(),
      model: v.union(model, v.null()),
      laughs: v.number(),
      answers: v.number(),
      /** 이어 쓰는 브라우저 수. 지금 브라우저도 센다. */
      devices: v.number(),
    }),
  ),
  handler: async (ctx, { session }) => {
    const member = await findMember(ctx, session);
    if (!member) return null;
    const sessions = await ctx.db
      .query("sessions")
      .withIndex("by_memberId", (q) => q.eq("memberId", member._id))
      .take(20);
    return {
      credits: member.credits,
      model: member.model ?? null,
      laughs: member.laughCount ?? 0,
      answers: member.answerCount ?? 0,
      devices: sessions.length,
    };
  },
});

import { v } from "convex/values";
import { query } from "./_generated/server";
import { findScore } from "./model/scores";
import { findMember } from "./model/session";
import { model } from "./schema";

const TOP = 20;

/** 그 주의 랭킹. 모두에게 같은 답을 주므로 Convex가 한 번 계산해 나눠 쓴다. */
export const top = query({
  args: { week: v.number() },
  returns: v.array(v.object({ id: v.id("scores"), model, laughs: v.number() })),
  handler: async (ctx, { week }) => {
    const scores = await ctx.db
      .query("scores")
      .withIndex("by_week_and_listed_and_laughs", (q) => q.eq("week", week).eq("listed", true))
      .order("desc")
      .take(TOP);
    return scores.map(({ _id, model, laughs }) => ({ id: _id, model, laughs }));
  },
});

/** 그 주의 내 점수. id로 랭킹에서 내 줄을 찾는다. 점수가 없으면 null이다. */
export const mine = query({
  args: { session: v.string(), week: v.number() },
  returns: v.union(
    v.null(),
    v.object({ id: v.id("scores"), laughs: v.number(), listed: v.boolean() }),
  ),
  handler: async (ctx, { session, week }) => {
    const member = await findMember(ctx, session);
    const score = member && (await findScore(ctx, member._id, week));
    return score && { id: score._id, laughs: score.laughs, listed: score.listed };
  },
});

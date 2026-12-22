import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const BATCH = 200;

/** 30일이 지난 질문을 지운다. 양이 많으면 나눠서 이어 지운다. */
export const purgeOldQuestions = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db
      .query("questions")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", Date.now() - KEEP_MS))
      .take(BATCH);
    for (const question of old) await ctx.db.delete("questions", question._id);
    if (old.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.maintenance.purgeOldQuestions, {});
    }
    return null;
  },
});

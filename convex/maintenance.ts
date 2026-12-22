import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const BATCH = 100;
/** 질문 하나에 딸린 기록은 이보다 적다. 10분 동안 거쳐 갈 수 있는 답변자 수로 정해진다. */
const PER_QUESTION = 200;

/** 30일이 지난 질문과 거기 딸린 답변, 그림, 배정, 신고를 지운다. 양이 많으면 나눠서 이어 지운다. */
export const purgeOldQuestions = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db
      .query("questions")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", Date.now() - KEEP_MS))
      .take(BATCH);
    for (const { _id: questionId, answerId } of old) {
      const assignments = await ctx.db
        .query("assignments")
        .withIndex("by_questionId_and_memberId", (q) => q.eq("questionId", questionId))
        .take(PER_QUESTION);
      for (const row of assignments) await ctx.db.delete("assignments", row._id);
      const reports = await ctx.db
        .query("reports")
        .withIndex("by_questionId_and_reporterId", (q) => q.eq("questionId", questionId))
        .take(PER_QUESTION);
      for (const row of reports) await ctx.db.delete("reports", row._id);
      if (answerId) {
        const answer = await ctx.db.get("answers", answerId);
        if (answer?.drawingId) await ctx.db.delete("drawings", answer.drawingId);
        await ctx.db.delete("answers", answerId);
      }
      await ctx.db.delete("questions", questionId);
    }
    if (old.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.maintenance.purgeOldQuestions, {});
    }
    return null;
  },
});

import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { recentReports } from "./model/reports";
import { syncScores } from "./model/scores";
import { reportReason } from "./schema";

/** 운영자가 Convex 대시보드나 `npx convex run`으로만 부르는 함수. 화면에서는 부를 수 없다. */

/** 기다리는 이의 제기와, 그 사람이 신고받은 내용. 오래된 것부터 본다. */
export const appeals = internalQuery({
  args: {},
  returns: v.array(
    v.object({
      memberId: v.id("members"),
      name: v.union(v.string(), v.null()),
      blockedUntil: v.union(v.number(), v.null()),
      reports: v.array(
        v.object({
          kind: v.union(v.literal("answer"), v.literal("question")),
          reason: reportReason,
          question: v.union(v.string(), v.null()),
          /** 글이 null이면 그림 답변이거나 지워진 답이다. */
          answer: v.union(v.string(), v.null()),
        }),
      ),
    }),
  ),
  handler: async (ctx) => {
    const waiting = await ctx.db
      .query("members")
      .withIndex("by_appealedAt", (q) => q.gt("appealedAt", 0))
      .take(20);
    return await Promise.all(
      waiting.map(async (member) => {
        const reports = await ctx.db
          .query("reports")
          .withIndex("by_targetId", (q) => q.eq("targetId", member._id))
          .order("desc")
          .take(20);
        return {
          memberId: member._id,
          name: member.model?.name ?? null,
          blockedUntil: member.blockedUntil ?? null,
          reports: await Promise.all(
            reports.map(async (r) => {
              const question = await ctx.db.get("questions", r.questionId);
              const answer = question?.answerId
                ? await ctx.db.get("answers", question.answerId)
                : null;
              return {
                kind: r.kind,
                reason: r.reason,
                question: question?.text ?? null,
                answer: r.kind === "answer" ? (answer?.text ?? null) : null,
              };
            }),
          ),
        };
      }),
    );
  },
});

/** 이의 제기를 처리한다. 받아들이면 제한을 풀고, 최근 신고를 다시 세지 않는다. */
export const resolveAppeal = internalMutation({
  args: { memberId: v.id("members"), accept: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { memberId, accept }) => {
    if (!accept) {
      await ctx.db.patch("members", memberId, { appealedAt: undefined });
      return null;
    }
    for (const report of await recentReports(ctx, memberId)) {
      await ctx.db.patch("reports", report._id, { dismissed: true });
    }
    await ctx.db.patch("members", memberId, { appealedAt: undefined, blockedUntil: undefined });
    await syncScores(ctx, memberId);
    return null;
  },
});

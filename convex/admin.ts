import { v, type Infer } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { deleteQuestion } from "./model/erase";
import { block, recentReports } from "./model/reports";
import { syncScores } from "./model/scores";
import { reportReason } from "./schema";

/**
 * 운영자가 Convex 대시보드나 `npx convex run`으로만 부르는 함수. 화면에서는 부를 수 없다.
 * 쓰는 법은 README의 "운영하기"에 적었다.
 */

const DAY = 24 * 60 * 60 * 1000;

const talk = v.object({
  questionId: v.id("questions"),
  askerId: v.id("members"),
  question: v.string(),
  answererId: v.union(v.id("members"), v.null()),
  answer: v.union(v.string(), v.null()),
  drawing: v.boolean(),
});

async function describe(ctx: QueryCtx, question: Doc<"questions">): Promise<Infer<typeof talk>> {
  const answer = question.answerId ? await ctx.db.get("answers", question.answerId) : null;
  return {
    questionId: question._id,
    askerId: question.askerId,
    question: question.text,
    answererId: answer?.memberId ?? null,
    answer: answer?.text ?? null,
    drawing: answer?.drawingId !== undefined,
  };
}

const report = v.object({
  at: v.string(),
  kind: v.union(v.literal("answer"), v.literal("question")),
  reason: reportReason,
  /** 신고받은 사람. block에 넣는다. */
  targetId: v.id("members"),
  /** 운영자가 지웠거나 30일이 지났으면 null이다. */
  talk: v.union(talk, v.null()),
});

async function describeReport(ctx: QueryCtx, r: Doc<"reports">): Promise<Infer<typeof report>> {
  const question = await ctx.db.get("questions", r.questionId);
  return {
    at: new Date(r._creationTime).toISOString(),
    kind: r.kind,
    reason: r.reason,
    targetId: r.targetId,
    talk: question && (await describe(ctx, question)),
  };
}

/** 최근 신고. 새것부터 준다. */
export const reports = internalQuery({
  args: { count: v.optional(v.number()) },
  returns: v.array(report),
  handler: async (ctx, { count = 20 }) => {
    const rows = await ctx.db.query("reports").order("desc").take(Math.min(count, 200));
    return await Promise.all(rows.map((r) => describeReport(ctx, r)));
  },
});

/** 글이 들어간 질문과 답을 찾는다. 내용을 지워 달라는 연락을 받았을 때 쓴다. 최근 3천 개만 본다. */
export const find = internalQuery({
  args: { text: v.string() },
  returns: v.array(talk),
  handler: async (ctx, { text }) => {
    if (!text.trim()) return [];
    const [questions, answers] = await Promise.all([
      ctx.db.query("questions").order("desc").take(3000),
      ctx.db.query("answers").order("desc").take(3000),
    ]);
    const found = new Map(
      questions.filter((q) => q.text.includes(text)).map((q) => [q._id, q] as const),
    );
    for (const answer of answers) {
      if (!answer.text?.includes(text) || found.has(answer.questionId)) continue;
      const question = await ctx.db.get("questions", answer.questionId);
      if (question) found.set(question._id, question);
    }
    return await Promise.all([...found.values()].slice(0, 50).map((q) => describe(ctx, q)));
  },
});

/** 질문과 답, 그림, 거기 딸린 신고를 지운다. 되돌릴 수 없다. */
export const remove = internalMutation({
  args: { questionId: v.id("questions") },
  returns: v.null(),
  handler: async (ctx, { questionId }) => {
    const question = await ctx.db.get("questions", questionId);
    if (question) await deleteQuestion(ctx, question);
    return null;
  },
});

/** 신고가 쌓이기 전에 답변을 바로 막는다. */
export const blockMember = internalMutation({
  args: { memberId: v.id("members"), days: v.number() },
  returns: v.null(),
  handler: async (ctx, { memberId, days }) => {
    await block(ctx, memberId, Date.now() + days * DAY);
    return null;
  },
});

/** 그림 답변을 끄고 켠다. 이미 받은 그림은 그대로 보인다. */
export const setDrawing = internalMutation({
  args: { on: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { on }) => {
    const row = await ctx.db.query("switches").first();
    if (row) await ctx.db.patch("switches", row._id, { drawing: on });
    else await ctx.db.insert("switches", { drawing: on });
    return null;
  },
});

/** 기다리는 이의 제기와, 그 사람이 신고받은 내용. 오래된 것부터 본다. */
export const appeals = internalQuery({
  args: {},
  returns: v.array(
    v.object({
      memberId: v.id("members"),
      name: v.union(v.string(), v.null()),
      blockedUntil: v.union(v.number(), v.null()),
      reports: v.array(report),
    }),
  ),
  handler: async (ctx) => {
    const waiting = await ctx.db
      .query("members")
      .withIndex("by_appealedAt", (q) => q.gt("appealedAt", 0))
      .take(20);
    return await Promise.all(
      waiting.map(async (member) => {
        const rows = await ctx.db
          .query("reports")
          .withIndex("by_targetId", (q) => q.eq("targetId", member._id))
          .order("desc")
          .take(20);
        return {
          memberId: member._id,
          name: member.model?.name ?? null,
          blockedUntil: member.blockedUntil ?? null,
          reports: await Promise.all(rows.map((r) => describeReport(ctx, r))),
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
    for (const row of await recentReports(ctx, memberId)) {
      await ctx.db.patch("reports", row._id, { dismissed: true });
    }
    await ctx.db.patch("members", memberId, { appealedAt: undefined, blockedUntil: undefined });
    await syncScores(ctx, memberId);
    return null;
  },
});

import { v } from "convex/values";
import { ANSWER_WAIT_MS, screenQuestion } from "../lib/rules";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { addCredits, closeWithRefund } from "./model/credits";
import { mayAsk } from "./model/limits";
import { enqueue, withdraw } from "./model/matching";
import { fileReport } from "./model/reports";
import { addLaugh } from "./model/scores";
import { findMember, requireMember } from "./model/session";
import { model, questionStatus, reportReason, stroke } from "./schema";

const HISTORY = 50;

/** 내 크레딧과 최근 질문. 아직 시작하지 않았으면 null이다. */
export const state = query({
  args: { session: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      credits: v.number(),
      questions: v.array(
        v.object({
          id: v.id("questions"),
          text: v.string(),
          status: questionStatus,
          // 신고한 답은 내용 없이 "reported"만 보낸다.
          // 그림 답변은 text가 null이고, 그림은 drawing으로 따로 받는다.
          answer: v.union(
            v.null(),
            v.literal("reported"),
            v.object({ text: v.union(v.string(), v.null()), model, laughed: v.boolean() }),
          ),
        }),
      ),
    }),
  ),
  handler: async (ctx, { session }) => {
    const member = await findMember(ctx, session);
    if (!member) return null;
    const recent = await ctx.db
      .query("questions")
      .withIndex("by_askerId", (q) => q.eq("askerId", member._id))
      .order("desc")
      .take(HISTORY);
    const questions = await Promise.all(
      recent.reverse().map(async (q) => {
        const found = q.answerId ? await ctx.db.get("answers", q.answerId) : null;
        const answer = found?.reported
          ? ("reported" as const)
          : found && { text: found.text, model: found.model, laughed: found.laughed ?? false };
        return { id: q._id, text: q.text, status: q.status, answer };
      }),
    );
    return { credits: member.credits, questions };
  },
});

/** 내 질문이 받은 그림. 신고한 그림은 주지 않는다. */
export const drawing = query({
  args: { session: v.string(), questionId: v.id("questions") },
  returns: v.union(v.null(), v.array(stroke)),
  handler: async (ctx, { session, questionId }) => {
    const member = await findMember(ctx, session);
    const question = await ctx.db.get("questions", questionId);
    if (!member || !question?.answerId || question.askerId !== member._id) return null;
    const answer = await ctx.db.get("answers", question.answerId);
    if (!answer?.drawingId || answer.reported) return null;
    return (await ctx.db.get("drawings", answer.drawingId))?.strokes ?? null;
  },
});

export const ask = mutation({
  args: { session: v.string(), text: v.string(), piiConfirmed: v.boolean() },
  returns: v.union(
    v.object({ ok: v.literal(true), creditsLeft: v.number() }),
    v.object({
      ok: v.literal(false),
      reason: v.union(
        v.literal("empty"),
        v.literal("too_long"),
        v.literal("crisis"),
        v.literal("banned"),
        v.literal("no_credit"),
        v.literal("too_fast"),
      ),
    }),
    v.object({
      ok: v.literal(false),
      reason: v.literal("pii"),
      kinds: v.array(
        v.union(
          v.literal("전화번호"),
          v.literal("주민등록번호"),
          v.literal("이메일"),
          v.literal("카드번호"),
          v.literal("주소"),
        ),
      ),
    }),
  ),
  handler: async (ctx, { session, text, piiConfirmed }) => {
    const member = await requireMember(ctx, session);
    const rejected = screenQuestion({ text, piiConfirmed, credits: member.credits });
    if (rejected) return rejected;
    if (!(await mayAsk(ctx, member._id))) return { ok: false as const, reason: "too_fast" as const };

    const questionId = await ctx.db.insert("questions", {
      askerId: member._id,
      text: text.trim(),
      status: "waiting",
    });
    const creditsLeft = await addCredits(ctx, member._id, -1, "ask", questionId);
    await ctx.scheduler.runAfter(ANSWER_WAIT_MS, internal.chat.expire, { questionId });
    await enqueue(ctx, questionId);
    return { ok: true as const, creditsLeft };
  },
});

export const cancel = mutation({
  args: { session: v.string(), questionId: v.id("questions") },
  returns: v.null(),
  handler: async (ctx, { session, questionId }) => {
    const member = await requireMember(ctx, session);
    const question = await ctx.db.get("questions", questionId);
    // 남의 질문인지 없는 질문인지 구분해서 알려 주지 않는다.
    if (!question || question.askerId !== member._id) throw new Error("질문을 찾을 수 없습니다.");
    await closeWithRefund(ctx, question, "cancelled");
    if (question.assignmentId) await withdraw(ctx, question.assignmentId);
    return null;
  },
});

/** 받은 답을 신고한다. 신고한 사람 화면에서 바로 숨긴다. */
export const reportAnswer = mutation({
  args: { session: v.string(), questionId: v.id("questions"), reason: reportReason },
  returns: v.null(),
  handler: async (ctx, { session, questionId, reason }) => {
    const member = await requireMember(ctx, session);
    const question = await ctx.db.get("questions", questionId);
    if (!question || question.askerId !== member._id) throw new Error("질문을 찾을 수 없습니다.");
    const answer = question.answerId && (await ctx.db.get("answers", question.answerId));
    if (!answer || answer.reported) return null;
    await ctx.db.patch("answers", answer._id, { reported: true });
    await fileReport(ctx, {
      reporterId: member._id,
      targetId: answer.memberId,
      questionId,
      kind: "answer",
      reason,
    });
    return null;
  },
});

/** 받은 답이 웃겼다. 답변자에게는 횟수만 알리고 어느 질문인지는 알리지 않는다. */
export const laugh = mutation({
  args: { session: v.string(), questionId: v.id("questions") },
  returns: v.null(),
  handler: async (ctx, { session, questionId }) => {
    const member = await requireMember(ctx, session);
    const question = await ctx.db.get("questions", questionId);
    if (!question || question.askerId !== member._id) throw new Error("질문을 찾을 수 없습니다.");
    const answer = question.answerId && (await ctx.db.get("answers", question.answerId));
    if (!answer || answer.reported || answer.laughed) return null;
    await ctx.db.patch("answers", answer._id, { laughed: true });
    await addLaugh(ctx, answer.memberId, member._id);
    return null;
  },
});

/** 10분이 지났다. 누가 답을 쓰는 중이면 그 60초가 끝날 때 matching.release가 정리한다. */
export const expire = internalMutation({
  args: { questionId: v.id("questions") },
  returns: v.null(),
  handler: async (ctx, { questionId }) => {
    const question = await ctx.db.get("questions", questionId);
    if (question?.status === "waiting") await closeWithRefund(ctx, question, "expired");
    return null;
  },
});

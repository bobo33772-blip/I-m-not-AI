import { v } from "convex/values";
import { ANSWER_WAIT_MS, screenQuestion } from "../lib/rules";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { addCredits, closeWithRefund } from "./model/credits";
import { findMember, requireMember } from "./model/session";
import { questionStatus } from "./schema";

const HISTORY = 50;

/** 내 크레딧과 최근 질문. 아직 시작하지 않았으면 null이다. */
export const state = query({
  args: { session: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      credits: v.number(),
      questions: v.array(
        v.object({ id: v.id("questions"), text: v.string(), status: questionStatus }),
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
    return {
      credits: member.credits,
      questions: recent.reverse().map((q) => ({ id: q._id, text: q.text, status: q.status })),
    };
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

    const questionId = await ctx.db.insert("questions", {
      askerId: member._id,
      text: text.trim(),
      status: "waiting",
    });
    const creditsLeft = await addCredits(ctx, member._id, -1, "ask", questionId);
    await ctx.scheduler.runAfter(ANSWER_WAIT_MS, internal.chat.expire, { questionId });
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
    return null;
  },
});

export const expire = internalMutation({
  args: { questionId: v.id("questions") },
  returns: v.null(),
  handler: async (ctx, { questionId }) => {
    const question = await ctx.db.get("questions", questionId);
    if (question) await closeWithRefund(ctx, question, "expired");
    return null;
  },
});

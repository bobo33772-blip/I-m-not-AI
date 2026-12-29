import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { deleteQuestion, eraseHistoryBatch, eraseMember } from "./model/erase";

const DAY = 24 * 60 * 60 * 1000;
/** 처리방침(app/privacy)에 적은 기간이다. 바꾸면 거기도 고친다. */
const KEEP_MS = 30 * DAY;
const IDLE_MS = 365 * DAY;
const BATCH = 100;
/** 회원 하나를 지울 때 여러 표를 건드려서 조금씩 지운다. */
const MEMBERS = 20;

/** 30일이 지난 질문과 거기 딸린 답변, 그림, 배정, 신고를 지운다. 양이 많으면 나눠서 이어 지운다. */
export const purgeOldQuestions = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db
      .query("questions")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", Date.now() - KEEP_MS))
      .take(BATCH);
    for (const question of old) await deleteQuestion(ctx, question);
    if (old.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.maintenance.purgeOldQuestions, {});
    }
    return null;
  },
});

/** 30일이 지난 반응, 랭킹 점수, 크레딧 기록을 지운다. 크레딧 잔액은 회원에게 따로 있다. */
export const purgeOldRecords = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    let more = false;
    for (const table of ["laughs", "scores", "creditLedger"] as const) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_creation_time", (q) => q.lt("_creationTime", Date.now() - KEEP_MS))
        .take(BATCH);
      for (const { _id } of rows) await ctx.db.delete(_id);
      more ||= rows.length === BATCH;
    }
    if (more) await ctx.scheduler.runAfter(0, internal.maintenance.purgeOldRecords, {});
    return null;
  },
});

/** 1년 동안 묻지도 답하지도 않은 회원을 지운다. */
export const purgeIdleMembers = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const idle = await ctx.db
      .query("members")
      .withIndex("by_activeAt", (q) => q.gt("activeAt", 0).lt("activeAt", Date.now() - IDLE_MS))
      .take(MEMBERS);
    for (const { _id } of idle) await eraseMember(ctx, _id);
    if (idle.length === MEMBERS) {
      await ctx.scheduler.runAfter(0, internal.maintenance.purgeIdleMembers, {});
    }
    return null;
  },
});

/** 도배를 막으려고 센 횟수를 지운다. 가장 긴 제한이 1시간이라 하루가 지나면 쓸모가 없다. */
export const purgeRateLimits = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await ctx.runMutation(components.rateLimiter.lib.clearAll, { before: Date.now() - DAY });
    return null;
  },
});

/** 지운 회원의 남은 기록을 나눠서 지운다(model/erase.ts). */
export const eraseHistory = internalMutation({
  args: { memberId: v.id("members"), questionsAfter: v.number(), answersAfter: v.number() },
  returns: v.null(),
  handler: async (ctx, { memberId, ...from }) => {
    const next = await eraseHistoryBatch(ctx, memberId, from);
    if (next) {
      await ctx.scheduler.runAfter(0, internal.maintenance.eraseHistory, { memberId, ...next });
    }
    return null;
  },
});

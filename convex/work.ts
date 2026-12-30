import { v } from "convex/values";
import { screenDrawing, unpack, type Stroke } from "../lib/drawing";
import { screenModel } from "../lib/model";
import { LEAVE_GRACE_MS, MAX_PASSES, sameAnswer, screenAnswer } from "../lib/rules";
import { visible } from "../lib/safety";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { addCredits, closeWithRefund } from "./model/credits";
import { callerNetwork, mayWorry } from "./model/limits";
import {
  dropSignals,
  endShift,
  findSignal,
  findWaiter,
  hasSeen,
  makeAvailable,
  matchAll,
  passOn,
  pause,
  release,
  touch,
} from "./model/matching";
import { fileReport } from "./model/reports";
import { drawingOn } from "./model/switches";
import { syncScores } from "./model/scores";
import { findMember, requireMember, requireSession, sha256 } from "./model/session";
import { model, reportReason, stroke } from "./schema";

/** 답변자 화면에 필요한 것. 질문은 지금 맡은 하나만 준다. */
export const state = query({
  args: { session: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      credits: v.number(),
      laughs: v.number(),
      model: v.union(model, v.null()),
      blockedUntil: v.union(v.number(), v.null()),
      appealed: v.boolean(),
      /** 답하지 않은 질문이 많아서 이 시각까지 쉰다. */
      restUntil: v.union(v.number(), v.null()),
      /** 답하지 않고 몇 번 더 넘기면 쉬는지. */
      passesLeft: v.number(),
      /** 그림으로 답할 수 있는지. 운영자가 끌 수 있다. */
      drawing: v.boolean(),
      phase: v.union(
        v.literal("off"),
        v.literal("available"),
        v.literal("busy"),
        v.literal("paused"),
      ),
      notice: v.union(
        v.null(),
        v.literal("timeout"),
        v.literal("silent"),
        v.literal("cancelled"),
      ),
      job: v.union(
        v.null(),
        v.object({ id: v.id("assignments"), text: v.string(), deadline: v.number() }),
      ),
    }),
  ),
  handler: async (ctx, { session }) => {
    const member = await findMember(ctx, session);
    if (!member) return null;
    const waiter = await findWaiter(ctx, member._id);
    const assignment = waiter?.assignmentId
      ? await ctx.db.get("assignments", waiter.assignmentId)
      : null;
    const question = assignment && (await ctx.db.get("questions", assignment.questionId));
    return {
      credits: member.credits,
      laughs: member.laughCount ?? 0,
      model: member.model ?? null,
      blockedUntil: member.blockedUntil ?? null,
      appealed: member.appealedAt !== undefined,
      restUntil: member.restUntil ?? null,
      passesLeft: MAX_PASSES - (member.passes ?? 0),
      drawing: await drawingOn(ctx),
      phase: waiter?.state ?? ("off" as const),
      notice: waiter?.notice ?? null,
      job:
        assignment && question
          ? { id: assignment._id, text: question.text, deadline: assignment.deadline }
          : null,
    };
  },
});

export const saveModel = mutation({
  args: { session: v.string(), model },
  returns: v.union(
    v.null(),
    v.literal("name_too_long"),
    v.literal("name_banned"),
    v.literal("name_taken"),
    v.literal("strengths"),
  ),
  handler: async (ctx, { session, model }) => {
    const member = await requireMember(ctx, session);
    const rejected = screenModel(model);
    if (rejected) return rejected;
    await ctx.db.patch("members", member._id, {
      model: { ...model, name: visible(model.name ?? "") || null },
    });
    await syncScores(ctx, member._id);
    return null;
  },
});

/** 화면이 붙인 번호. 길게 보내도 짧게만 저장한다. */
const pageId = (page: string) => page.slice(0, 32);

/** 질문을 받기 시작한다. 이미 받고 있으면 아무 일도 하지 않는다. */
export const clockIn = mutation({
  args: { session: v.string(), page: v.string() },
  returns: v.null(),
  handler: async (ctx, { session, page }) => {
    const member = await requireMember(ctx, session);
    if (!member.model) throw new Error("모델을 먼저 만들어 주세요.");
    if ((member.blockedUntil ?? 0) > Date.now()) throw new Error("지금은 답변할 수 없습니다.");
    if ((member.restUntil ?? 0) > Date.now()) throw new Error("잠깐 쉬는 중입니다.");
    await touch(ctx, await requireSession(ctx, session), pageId(page));
    const waiter = await findWaiter(ctx, member._id);
    if (waiter && waiter.state !== "paused") return null;
    const waiterId =
      waiter?._id ??
      (await ctx.db.insert("waiters", {
        memberId: member._id,
        state: "paused",
        since: Date.now(),
        assignmentId: null,
        notice: null,
      }));
    await ctx.db.patch("waiters", waiterId, { network: await callerNetwork(ctx) });
    await makeAvailable(ctx, waiterId);
    return null;
  },
});

/** 화면이 켜져 있다는 신호. 화면의 남은 시간을 맞추도록 서버 시각을 돌려준다. */
export const signal = mutation({
  args: { session: v.string(), page: v.string() },
  returns: v.number(),
  handler: async (ctx, { session, page }) => {
    const current = await requireSession(ctx, session);
    if (await findWaiter(ctx, current.memberId)) await touch(ctx, current, pageId(page));
    return Date.now();
  },
});

export const clockOut = mutation({
  args: { session: v.string() },
  returns: v.null(),
  handler: async (ctx, { session }) => {
    const member = await requireMember(ctx, session);
    const waiter = await findWaiter(ctx, member._id);
    if (waiter) await endShift(ctx, waiter);
    return null;
  },
});

/** 화면이 닫혔다. 새로고침일 수 있어서 잠깐 기다렸다가 신호가 없으면 그만둔 것으로 본다. */
export const leaving = mutation({
  args: { session: v.string(), page: v.string() },
  returns: v.null(),
  handler: async (ctx, { session, page }) => {
    const { memberId } = await requireSession(ctx, session);
    const last = await findSignal(ctx, memberId, pageId(page));
    if (last) {
      await ctx.scheduler.runAfter(LEAVE_GRACE_MS, internal.work.leaveIfSilent, {
        memberId,
        lastSeen: last.lastSeen,
        page: last.page,
      });
    }
    return null;
  },
});

export const leaveIfSilent = internalMutation({
  args: { memberId: v.id("members"), lastSeen: v.number(), page: v.string() },
  returns: v.null(),
  handler: async (ctx, { memberId, lastSeen, page }) => {
    const last = await findSignal(ctx, memberId, page);
    if (last?.lastSeen === lastSeen) await dropSignals(ctx, memberId, (s) => s._id === last._id);
    return null;
  },
});

export const match = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await matchAll(ctx);
    return null;
  },
});

/** 질문을 받고 10초가 지났다. 받았다는 신호가 없으면 꺼진 화면이다. 60초를 기다리지 않고 넘긴다. */
export const checkSeen = internalMutation({
  args: { assignmentId: v.id("assignments") },
  returns: v.null(),
  handler: async (ctx, { assignmentId }) => {
    const assignment = await ctx.db.get("assignments", assignmentId);
    if (assignment?.outcome !== "active" || (await hasSeen(ctx, assignment))) return null;
    await pause(ctx, assignment, "silent");
    await release(ctx, assignment, "left");
    return null;
  },
});

/** 60초가 지났다. */
export const timeout = internalMutation({
  args: { assignmentId: v.id("assignments") },
  returns: v.null(),
  handler: async (ctx, { assignmentId }) => {
    const assignment = await ctx.db.get("assignments", assignmentId);
    if (assignment?.outcome !== "active") return null;
    await pause(ctx, assignment, "timeout");
    await release(ctx, assignment, "timeout");
    return null;
  },
});

/** 내가 지금 맡은 배정. 남의 것이거나 끝났거나 60초가 지났으면 null이다. */
async function currentJob(
  ctx: MutationCtx,
  session: string,
  assignmentId: Id<"assignments">,
): Promise<{
  member: Doc<"members">;
  waiter: Doc<"waiters">;
  assignment: Doc<"assignments">;
} | null> {
  const member = await requireMember(ctx, session);
  const waiter = await findWaiter(ctx, member._id);
  if (waiter?.assignmentId !== assignmentId) return null;
  const assignment = await ctx.db.get("assignments", assignmentId);
  if (assignment?.outcome !== "active" || Date.now() > assignment.deadline) return null;
  return { member, waiter, assignment };
}

const hashDrawing = (strokes: Stroke[]) =>
  sha256(strokes.map((s) => `${s.color},${s.size},${unpack(s.points)}`).join("|"));

/** 같은 답을 되풀이해 크레딧을 버는 것을 막는다. 최근 답 몇 개만 본다. */
async function isRepeat(
  ctx: MutationCtx,
  memberId: Id<"members">,
  answer: { text: string } | { drawingHash: string },
) {
  const recent = await ctx.db
    .query("answers")
    .withIndex("by_memberId", (q) => q.eq("memberId", memberId))
    .order("desc")
    .take(5);
  return recent.some((a) =>
    "text" in answer
      ? a.text !== null && sameAnswer(a.text, answer.text)
      : a.drawingHash === answer.drawingHash,
  );
}

export const answer = mutation({
  args: {
    session: v.string(),
    assignmentId: v.id("assignments"),
    content: v.union(v.object({ text: v.string() }), v.object({ strokes: v.array(stroke) })),
  },
  returns: v.union(
    v.literal("ok"),
    v.literal("late"),
    v.literal("empty"),
    v.literal("too_short"),
    v.literal("repeat"),
    v.literal("too_long"),
    v.literal("crisis"),
    v.literal("banned"),
    v.literal("contact"),
    v.literal("too_big"),
    v.literal("too_simple"),
    v.literal("broken"),
    v.literal("drawing_off"),
  ),
  handler: async (ctx, { session, assignmentId, content }) => {
    const job = await currentJob(ctx, session, assignmentId);
    if (!job?.member.model) return "late";
    if ("strokes" in content && !(await drawingOn(ctx))) return "drawing_off";
    const rejected =
      "text" in content ? screenAnswer(content.text) : screenDrawing(content.strokes);
    if (rejected) return rejected;

    const { member, waiter, assignment } = job;
    const made =
      "text" in content
        ? { text: content.text.trim() }
        : { drawingHash: await hashDrawing(content.strokes) };
    if (await isRepeat(ctx, member._id, made)) return "repeat";
    const answerId = await ctx.db.insert("answers", {
      questionId: assignment.questionId,
      memberId: member._id,
      text: null,
      ...made,
      ...("strokes" in content && {
        drawingId: await ctx.db.insert("drawings", { strokes: content.strokes }),
      }),
      model: job.member.model,
      reported: false,
    });
    await ctx.db.patch("assignments", assignmentId, { outcome: "answered" });
    await ctx.db.patch("questions", assignment.questionId, {
      status: "answered",
      assignmentId: undefined,
      answerId,
    });
    await ctx.db.patch("members", member._id, {
      answerCount: (member.answerCount ?? 0) + 1,
      passes: 0,
    });
    await addCredits(ctx, member._id, 1, "answer", assignment.questionId);
    await makeAvailable(ctx, waiter._id);
    return "ok";
  },
});

/** 답하지 않고 넘긴다. 신고 이유가 있으면 질문자를 신고한다. */
export const skip = mutation({
  args: {
    session: v.string(),
    assignmentId: v.id("assignments"),
    report: v.union(reportReason, v.null()),
  },
  returns: v.null(),
  handler: async (ctx, { session, assignmentId, report }) => {
    const job = await currentJob(ctx, session, assignmentId);
    if (!job) return null;
    const { member, waiter, assignment } = job;
    if (report) {
      const question = await ctx.db.get("questions", assignment.questionId);
      if (question) {
        await fileReport(ctx, {
          reporterId: member._id,
          targetId: question.askerId,
          questionId: question._id,
          kind: "question",
          reason: report,
        });
      }
    }
    await release(ctx, assignment, "skipped");
    await passOn(ctx, waiter);
    return null;
  },
});

/**
 * 답변자가 질문자를 걱정한다. 필터가 놓친 자해 신호를 사람이 잡는 길이다.
 * 질문을 닫고 환불하고, 질문자에게 상담 번호를 보여 준다. 신고로 세지 않는다.
 * 너무 자주 누르면 닫지 않고 다음 사람에게 넘긴다. 정말 위험하면 그 사람이 누를 수 있다.
 */
export const worry = mutation({
  args: { session: v.string(), assignmentId: v.id("assignments") },
  returns: v.null(),
  handler: async (ctx, { session, assignmentId }) => {
    const job = await currentJob(ctx, session, assignmentId);
    if (!job) return null;
    if (await mayWorry(ctx)) {
      await ctx.db.patch("assignments", assignmentId, { outcome: "worried" });
      const question = await ctx.db.get("questions", job.assignment.questionId);
      if (question) await closeWithRefund(ctx, question, "worried");
    } else {
      await release(ctx, job.assignment, "skipped");
    }
    await passOn(ctx, job.waiter);
    return null;
  },
});

/** 신고로 막힌 사람이 다시 봐 달라고 한다. 운영자가 admin.appeals에서 본다. */
export const appeal = mutation({
  args: { session: v.string() },
  returns: v.null(),
  handler: async (ctx, { session }) => {
    const member = await requireMember(ctx, session);
    if ((member.blockedUntil ?? 0) > Date.now() && member.appealedAt === undefined) {
      await ctx.db.patch("members", member._id, { appealedAt: Date.now() });
    }
    return null;
  },
});

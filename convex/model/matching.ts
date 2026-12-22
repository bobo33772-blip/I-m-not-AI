import {
  ANSWER_LIMIT_MS,
  ANSWER_WAIT_MS,
  SILENT_AFTER_MS,
} from "../../lib/rules";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { closeWithRefund } from "./credits";

/**
 * 질문과 답변자를 잇는다. 모두 부른 함수의 트랜잭션 안에서 돈다.
 * 질문이 waiting이 되면 dispatch를, 답변자가 available이 되면 findWork를 부른다.
 */

const SCAN = 50;

export async function findWaiter(ctx: QueryCtx | MutationCtx, memberId: Id<"members">) {
  return await ctx.db
    .query("waiters")
    .withIndex("by_memberId", (q) => q.eq("memberId", memberId))
    .unique();
}

export async function findSignal(ctx: MutationCtx, memberId: Id<"members">) {
  return await ctx.db
    .query("signals")
    .withIndex("by_memberId", (q) => q.eq("memberId", memberId))
    .unique();
}

/** 자기 질문과 한 번 받았던 질문은 다시 받지 않는다. */
async function canTake(
  ctx: MutationCtx,
  memberId: Id<"members">,
  question: Doc<"questions">,
): Promise<boolean> {
  if (question.askerId === memberId) return false;
  const before = await ctx.db
    .query("assignments")
    .withIndex("by_questionId_and_memberId", (q) =>
      q.eq("questionId", question._id).eq("memberId", memberId),
    )
    .first();
  return before === null;
}

async function assign(ctx: MutationCtx, question: Doc<"questions">, waiter: Doc<"waiters">) {
  const deadline = Date.now() + ANSWER_LIMIT_MS;
  const assignmentId = await ctx.db.insert("assignments", {
    questionId: question._id,
    memberId: waiter.memberId,
    deadline,
    outcome: "active",
  });
  await ctx.db.patch("questions", question._id, { status: "assigned", assignmentId });
  await ctx.db.patch("waiters", waiter._id, { state: "busy", assignmentId, since: Date.now() });
  await ctx.scheduler.runAt(deadline, internal.work.timeout, { assignmentId });
}

/** 기다리는 질문을 가장 오래 기다린 답변자에게 준다. 아무도 없으면 질문은 계속 기다린다. */
export async function dispatch(ctx: MutationCtx, questionId: Id<"questions">) {
  const question = await ctx.db.get("questions", questionId);
  if (question?.status !== "waiting") return;
  const waiters = await ctx.db
    .query("waiters")
    .withIndex("by_state_and_since", (q) => q.eq("state", "available"))
    .take(SCAN);
  for (const waiter of waiters) {
    const signal = await findSignal(ctx, waiter.memberId);
    if (!signal || Date.now() - signal.lastSeen > SILENT_AFTER_MS) {
      await ctx.db.patch("waiters", waiter._id, { state: "paused", notice: "silent" });
    } else if (await canTake(ctx, waiter.memberId, question)) {
      return await assign(ctx, question, waiter);
    }
  }
}

/** 답변자를 대기로 돌리고, 밀린 질문이 있으면 오래된 것부터 바로 준다. */
export async function makeAvailable(
  ctx: MutationCtx,
  waiterId: Id<"waiters">,
  notice: Doc<"waiters">["notice"] = null,
) {
  await ctx.db.patch("waiters", waiterId, {
    state: "available",
    since: Date.now(),
    assignmentId: null,
    notice,
  });
  const waiter = (await ctx.db.get("waiters", waiterId))!;
  const questions = await ctx.db
    .query("questions")
    .withIndex("by_status", (q) => q.eq("status", "waiting"))
    .take(SCAN);
  for (const question of questions) {
    if (await canTake(ctx, waiter.memberId, question)) return await assign(ctx, question, waiter);
  }
}

/** 답을 못 받고 끝난 배정을 닫고 질문을 다음 사람에게 넘긴다. 10분이 지났으면 환불한다. */
export async function release(
  ctx: MutationCtx,
  assignment: Doc<"assignments">,
  outcome: "timeout" | "left" | "skipped",
) {
  await ctx.db.patch("assignments", assignment._id, { outcome });
  const question = await ctx.db.get("questions", assignment.questionId);
  if (!question || question.assignmentId !== assignment._id) return;
  if (Date.now() >= question._creationTime + ANSWER_WAIT_MS) {
    return await closeWithRefund(ctx, question, "expired");
  }
  await ctx.db.patch("questions", question._id, { status: "waiting", assignmentId: undefined });
  await dispatch(ctx, question._id);
}

/** 일을 그만둔다. 받아 둔 질문은 다음 사람에게 간다. */
export async function endShift(ctx: MutationCtx, waiter: Doc<"waiters">) {
  await ctx.db.delete("waiters", waiter._id);
  const signal = await findSignal(ctx, waiter.memberId);
  if (signal) await ctx.db.delete("signals", signal._id);
  const assignment = waiter.assignmentId && (await ctx.db.get("assignments", waiter.assignmentId));
  if (assignment?.outcome === "active") await release(ctx, assignment, "left");
}

/** 질문자가 취소했을 때 답을 쓰던 사람에게 알리고 다음 질문을 준다. */
export async function withdraw(ctx: MutationCtx, assignmentId: Id<"assignments">) {
  const assignment = await ctx.db.get("assignments", assignmentId);
  if (assignment?.outcome !== "active") return;
  await ctx.db.patch("assignments", assignmentId, { outcome: "cancelled" });
  const waiter = await findWaiter(ctx, assignment.memberId);
  if (waiter?.assignmentId === assignmentId) await makeAvailable(ctx, waiter._id, "cancelled");
}

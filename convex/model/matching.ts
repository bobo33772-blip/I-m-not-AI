import {
  ANSWER_LIMIT_MS,
  ANSWER_WAIT_MS,
  MAX_PASSES,
  REST_MS,
  SEEN_WITHIN_MS,
  SILENT_AFTER_MS,
} from "../../lib/rules";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { closeWithRefund } from "./credits";
import { mayPass } from "./limits";

/**
 * 질문과 답변자를 잇는다.
 *
 * 질문이 waiting이 되거나 답변자가 available이 되면 requestMatch로 짝짓기를 예약한다.
 * 부른 함수 안에서 바로 짝짓지 않는다. 여럿이 동시에 답을 끝내면 모두 같은 질문을 잡으려다
 * 부딪쳐서 답변 저장까지 실패한다. 예약한 함수는 부딪쳐도 Convex가 끝까지 다시 돌린다.
 */

const SCAN = 50;

export async function findWaiter(ctx: QueryCtx | MutationCtx, memberId: Id<"members">) {
  return await ctx.db
    .query("waiters")
    .withIndex("by_memberId", (q) => q.eq("memberId", memberId))
    .unique();
}

/** 한 회원이 동시에 열어 둘 수 있는 화면 수. 넘으면 오래된 신호부터 지운다. */
const MAX_PAGES = 10;

export async function findSignal(ctx: MutationCtx, memberId: Id<"members">, page: string) {
  return await ctx.db
    .query("signals")
    .withIndex("by_memberId_and_page", (q) => q.eq("memberId", memberId).eq("page", page))
    .unique();
}

/** 이 회원이 열어 둔 화면들의 신호. 최근 것부터 준다. */
async function signalsOf(ctx: MutationCtx, memberId: Id<"members">) {
  const signals = await ctx.db
    .query("signals")
    .withIndex("by_memberId_and_page", (q) => q.eq("memberId", memberId))
    .take(MAX_PAGES + 1);
  return signals.sort((a, b) => b.lastSeen - a.lastSeen);
}

const isAlive = (signal: Doc<"signals"> | undefined) =>
  signal !== undefined && Date.now() - signal.lastSeen <= SILENT_AFTER_MS;

/** 화면이 켜져 있다고 적는다. */
export async function touch(ctx: MutationCtx, session: Doc<"sessions">, page: string) {
  const { _id: sessionId, memberId } = session;
  const lastSeen = Date.now();
  const signal = await findSignal(ctx, memberId, page);
  if (signal) return await ctx.db.patch("signals", signal._id, { lastSeen, sessionId });
  // 갑자기 꺼진 화면은 닫혔다는 신호를 못 보내서 줄이 남는다. 새 화면을 열 때 치운다.
  const old = await signalsOf(ctx, memberId);
  for (const [i, s] of old.entries()) {
    if (!isAlive(s) || i >= MAX_PAGES - 1) await ctx.db.delete("signals", s._id);
  }
  await ctx.db.insert("signals", { memberId, sessionId, page, lastSeen });
}

/** 닫힌 화면의 신호를 지우고, 켜져 있는 화면이 하나도 없으면 일을 그만둔 것으로 본다. */
export async function dropSignals(
  ctx: MutationCtx,
  memberId: Id<"members">,
  closed: (signal: Doc<"signals">) => boolean,
) {
  const signals = await signalsOf(ctx, memberId);
  for (const s of signals) if (closed(s)) await ctx.db.delete("signals", s._id);
  if (isAlive(signals.find((s) => !closed(s)))) return;
  const waiter = await findWaiter(ctx, memberId);
  if (waiter) await endShift(ctx, waiter);
}

/** 이 브라우저가 회원에게서 떨어진다. 다른 기기에서 하던 일은 남긴다. */
export const dropSession = (ctx: MutationCtx, session: Doc<"sessions">) =>
  dropSignals(ctx, session.memberId, (s) => s.sessionId === session._id);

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
  await ctx.scheduler.runAfter(SEEN_WITHIN_MS, internal.work.checkSeen, { assignmentId });
  await ctx.scheduler.runAt(deadline, internal.work.timeout, { assignmentId });
}

/** 배정을 받은 뒤에 신호가 온 화면이 있는지 본다. 화면은 질문을 받자마자 신호를 보낸다. */
export async function hasSeen(ctx: MutationCtx, assignment: Doc<"assignments">) {
  const [latest] = await signalsOf(ctx, assignment.memberId);
  return latest !== undefined && latest.lastSeen >= assignment.deadline - ANSWER_LIMIT_MS;
}

/** 질문 주기를 멈춘다. 다시 누를 때까지 그대로다. */
async function stop(
  ctx: MutationCtx,
  waiterId: Id<"waiters">,
  notice: Doc<"waiters">["notice"] = null,
) {
  await ctx.db.patch("waiters", waiterId, {
    state: "paused",
    assignmentId: null,
    notice,
    since: Date.now(),
    network: undefined,
  });
}

/**
 * 답하지 않고 끝난 배정을 센다. 넘기기만이 아니라 시간을 넘기거나 그만둔 것도 센다. 넘기기만 세면
 * 일을 껐다 켜며 남의 질문을 계속 모을 수 있다. 질문자가 취소한 것은 답변자 탓이 아니라서 세지 않는다.
 * 쉬어야 하면 true를 돌려준다.
 */
async function countPass(ctx: MutationCtx, waiter: Doc<"waiters">): Promise<boolean> {
  const member = await ctx.db.get("members", waiter.memberId);
  if (!member) return false;
  const passes = (member.passes ?? 0) + 1;
  const network = waiter.network === undefined || (await mayPass(ctx, waiter.network));
  const rest = passes >= MAX_PASSES || !network;
  await ctx.db.patch(
    "members",
    member._id,
    rest ? { passes: 0, restUntil: Date.now() + REST_MS } : { passes },
  );
  return rest;
}

/** 답하지 않고 넘긴 사람에게 다음 질문을 준다. 너무 많이 넘겼으면 쉬게 한다. */
export async function passOn(ctx: MutationCtx, waiter: Doc<"waiters">) {
  if (await countPass(ctx, waiter)) await stop(ctx, waiter._id);
  else await makeAvailable(ctx, waiter._id);
}

/** 답을 못 한 답변자를 쉬게 한다. 자리를 비웠을 수 있어서 다시 누를 때까지 질문을 주지 않는다. */
export async function pause(
  ctx: MutationCtx,
  assignment: Doc<"assignments">,
  notice: "timeout" | "silent",
) {
  const waiter = await findWaiter(ctx, assignment.memberId);
  if (waiter?.assignmentId !== assignment._id) return;
  await countPass(ctx, waiter);
  await stop(ctx, waiter._id, notice);
}

async function requestMatch(ctx: MutationCtx) {
  await ctx.scheduler.runAfter(0, internal.work.match, {});
}

/** 오래된 질문부터, 오래 기다린 답변자에게 하나씩 준다. 짝이 없는 쪽은 계속 기다린다. */
export async function matchAll(ctx: MutationCtx) {
  const waiters: Doc<"waiters">[] = [];
  const available = await ctx.db
    .query("waiters")
    .withIndex("by_state_and_since", (q) => q.eq("state", "available"))
    .take(SCAN);
  if (available.length === 0) return;
  const questions = await ctx.db
    .query("questions")
    .withIndex("by_status", (q) => q.eq("status", "waiting"))
    .take(SCAN);
  if (questions.length === 0) return;

  for (const waiter of available) {
    const [latest] = await signalsOf(ctx, waiter.memberId);
    if (isAlive(latest)) waiters.push(waiter);
    else await stop(ctx, waiter._id, "silent");
  }

  for (const question of questions) {
    for (const [i, waiter] of waiters.entries()) {
      if (await canTake(ctx, waiter.memberId, question)) {
        await assign(ctx, question, waiter);
        waiters.splice(i, 1);
        break;
      }
    }
    if (waiters.length === 0) break;
  }
  // 한 번에 보는 수를 넘겼으면 나머지를 이어서 본다. 대기 중인 사람이 줄어들어서 끝이 있다.
  if (available.length === SCAN && waiters.length < SCAN) await requestMatch(ctx);
}

/** 새 질문을 대기열에 넣는다. */
export async function enqueue(ctx: MutationCtx, questionId: Id<"questions">) {
  await ctx.db.patch("questions", questionId, { status: "waiting", assignmentId: undefined });
  await requestMatch(ctx);
}

/** 답변자를 대기로 돌린다. 밀린 질문이 있으면 곧바로 온다. */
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
  await requestMatch(ctx);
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
  await enqueue(ctx, question._id);
}

/** 일을 그만둔다. 받아 둔 질문은 다음 사람에게 간다. */
export async function endShift(ctx: MutationCtx, waiter: Doc<"waiters">) {
  await ctx.db.delete("waiters", waiter._id);
  for (const s of await signalsOf(ctx, waiter.memberId)) await ctx.db.delete("signals", s._id);
  const assignment = waiter.assignmentId && (await ctx.db.get("assignments", waiter.assignmentId));
  if (assignment?.outcome !== "active") return;
  await countPass(ctx, waiter);
  await release(ctx, assignment, "left");
}

/** 질문자가 취소했을 때 답을 쓰던 사람에게 알리고 다음 질문을 준다. */
export async function withdraw(ctx: MutationCtx, assignmentId: Id<"assignments">) {
  const assignment = await ctx.db.get("assignments", assignmentId);
  if (assignment?.outcome !== "active") return;
  await ctx.db.patch("assignments", assignmentId, { outcome: "cancelled" });
  const waiter = await findWaiter(ctx, assignment.memberId);
  if (waiter?.assignmentId === assignmentId) await makeAvailable(ctx, waiter._id, "cancelled");
}

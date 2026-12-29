import type { WithoutSystemFields } from "convex/server";
import { blockMsFor, countReporters, REPORT_WINDOW_MS } from "../../lib/rules";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { callerNetwork } from "./limits";
import { endShift, findWaiter } from "./matching";
import { syncScores } from "./scores";

/** 신고를 남긴다. 7일 동안 서로 다른 사람이 여럿 신고했으면 답변 자격을 제한한다. */
export async function fileReport(
  ctx: MutationCtx,
  report: Omit<WithoutSystemFields<Doc<"reports">>, "network" | "dismissed">,
) {
  const same = await ctx.db
    .query("reports")
    .withIndex("by_questionId_and_reporterId", (q) =>
      q.eq("questionId", report.questionId).eq("reporterId", report.reporterId),
    )
    .first();
  if (same) return;

  const recent = (await recentReports(ctx, report.targetId)).filter((r) => !r.dismissed);
  const filed = { ...report, network: await callerNetwork(ctx) };
  await ctx.db.insert("reports", filed);

  const people = countReporters([...recent, filed]);
  if (people === countReporters(recent)) return; // 이미 센 사람이다.
  const blockMs = blockMsFor(people);
  if (!blockMs) return;

  await block(ctx, report.targetId, Date.now() + blockMs);
}

/** 그때까지 답변을 막는다. 더 길게 막혀 있으면 그대로 둔다. 기록을 지운 회원이면 아무 일도 없다. */
export async function block(ctx: MutationCtx, memberId: Id<"members">, until: number) {
  const member = await ctx.db.get("members", memberId);
  if (!member) return;
  await ctx.db.patch("members", memberId, {
    blockedUntil: Math.max(member.blockedUntil ?? 0, until),
  });
  await syncScores(ctx, memberId);
  const waiter = await findWaiter(ctx, memberId);
  if (waiter) await endShift(ctx, waiter);
}

export async function recentReports(ctx: MutationCtx, targetId: Id<"members">) {
  return await ctx.db
    .query("reports")
    .withIndex("by_targetId", (q) =>
      q.eq("targetId", targetId).gt("_creationTime", Date.now() - REPORT_WINDOW_MS),
    )
    .take(500);
}

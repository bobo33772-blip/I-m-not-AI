import type { WithoutSystemFields } from "convex/server";
import { blockMsFor, REPORT_WINDOW_MS } from "../../lib/rules";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { endShift, findWaiter } from "./matching";

/** 신고를 남긴다. 7일 동안 서로 다른 사람이 여럿 신고했으면 답변 자격을 제한한다. */
export async function fileReport(ctx: MutationCtx, report: WithoutSystemFields<Doc<"reports">>) {
  const same = await ctx.db
    .query("reports")
    .withIndex("by_questionId_and_reporterId", (q) =>
      q.eq("questionId", report.questionId).eq("reporterId", report.reporterId),
    )
    .first();
  if (same) return;

  const recent = await ctx.db
    .query("reports")
    .withIndex("by_targetId", (q) =>
      q.eq("targetId", report.targetId).gt("_creationTime", Date.now() - REPORT_WINDOW_MS),
    )
    .take(500);
  await ctx.db.insert("reports", report);

  const reporters = new Set(recent.map((r) => r.reporterId));
  if (reporters.has(report.reporterId)) return; // 한 사람이 여러 번 신고해도 한 명으로 센다.
  const blockMs = blockMsFor(reporters.size + 1);
  if (!blockMs) return;

  const target = await ctx.db.get("members", report.targetId);
  if (!target) return;
  await ctx.db.patch("members", target._id, {
    blockedUntil: Math.max(target.blockedUntil ?? 0, Date.now() + blockMs),
  });
  const waiter = await findWaiter(ctx, target._id);
  if (waiter) await endShift(ctx, waiter);
}

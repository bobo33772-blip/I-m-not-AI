import { weekOf, weekStart } from "../../lib/week";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { callerNetwork } from "./limits";

/**
 * 주간 랭킹 점수. 점수는 웃겼다고 한 사람 수다. 신고처럼 사람과 네트워크가 모두 달라야 따로 센다.
 * 친구나 다른 브라우저로 점수를 올리기 어렵게 하려는 것이다.
 *
 * 이름과 강점은 점수 줄에 복사해 둔다. 회원 표에서 읽으면 누가 답할 때마다 랭킹을 다시 계산한다.
 */

export async function findScore(ctx: QueryCtx, memberId: Id<"members">, week: number) {
  return await ctx.db
    .query("scores")
    .withIndex("by_memberId_and_week", (q) => q.eq("memberId", memberId).eq("week", week))
    .unique();
}

/** 이름이 없거나 그 주에 답변이 막힌 적이 있으면 랭킹에 올리지 않는다. */
function shown(member: Doc<"members">, week: number) {
  return {
    model: member.model!,
    listed: member.model!.name !== null && (member.blockedUntil ?? 0) <= weekStart(week),
  };
}

/**
 * 모델을 고치거나 답변이 막히거나 풀렸을 때 랭킹에 반영한다.
 * 지난주 랭킹도 공개되므로 남아 있는 주를 모두 고친다. 30일이 지나면 지워서 몇 줄뿐이다.
 */
export async function syncScores(ctx: MutationCtx, memberId: Id<"members">) {
  const scores = await ctx.db
    .query("scores")
    .withIndex("by_memberId_and_week", (q) => q.eq("memberId", memberId))
    .order("desc")
    .take(10);
  const member = scores.length > 0 && (await ctx.db.get("members", memberId));
  if (!member) return;
  for (const { _id, week } of scores) await ctx.db.patch("scores", _id, shown(member, week));
}

export async function addLaugh(
  ctx: MutationCtx,
  answererId: Id<"members">,
  askerId: Id<"members">,
) {
  const member = await ctx.db.get("members", answererId);
  if (!member?.model) return;
  await ctx.db.patch("members", answererId, { laughCount: (member.laughCount ?? 0) + 1 });

  const week = weekOf(Date.now());
  const network = await callerNetwork(ctx);
  const counted =
    (await ctx.db
      .query("laughs")
      .withIndex("by_answererId_and_week_and_askerId", (q) =>
        q.eq("answererId", answererId).eq("week", week).eq("askerId", askerId),
      )
      .first()) ??
    (await ctx.db
      .query("laughs")
      .withIndex("by_answererId_and_week_and_network", (q) =>
        q.eq("answererId", answererId).eq("week", week).eq("network", network),
      )
      .first());
  await ctx.db.insert("laughs", { answererId, askerId, week, network });
  if (counted) return;

  const score = await findScore(ctx, answererId, week);
  if (score) await ctx.db.patch("scores", score._id, { laughs: score.laughs + 1 });
  else {
    await ctx.db.insert("scores", { week, memberId: answererId, laughs: 1, ...shown(member, week) });
  }
}

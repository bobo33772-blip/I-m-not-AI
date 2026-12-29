import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** 크레딧은 여기서만 바꾼다. 잔액과 기록이 한 트랜잭션에서 같이 바뀐다. */
export async function addCredits(
  ctx: MutationCtx,
  memberId: Id<"members">,
  delta: 1 | -1,
  reason: Doc<"creditLedger">["reason"],
  questionId: Id<"questions">,
): Promise<number> {
  const member = await ctx.db.get("members", memberId);
  if (!member) throw new Error("회원이 없습니다.");
  const credits = member.credits + delta;
  if (credits < 0) throw new Error("크레딧이 부족합니다.");
  await ctx.db.patch("members", memberId, { credits, activeAt: Date.now() });
  await ctx.db.insert("creditLedger", { memberId, questionId, delta, reason });
  return credits;
}

/** 아직 답이 없는 질문만 닫고 환불한다. 이미 닫힌 질문은 그대로 둬서 두 번 환불하지 않는다. */
export async function closeWithRefund(
  ctx: MutationCtx,
  question: Doc<"questions">,
  status: "cancelled" | "expired" | "worried",
) {
  if (question.status !== "waiting" && question.status !== "assigned") return;
  await ctx.db.patch("questions", question._id, { status, assignmentId: undefined });
  // 질문자가 기록을 모두 지웠으면 돌려줄 곳이 없다.
  if (await ctx.db.get("members", question.askerId)) {
    await addCredits(ctx, question.askerId, 1, status, question._id);
  }
}

import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { closeWithRefund } from "./credits";
import { dropSignals, withdraw } from "./matching";

/** 질문 하나에 딸린 기록은 이보다 적다. 10분 동안 거쳐 갈 수 있는 답변자 수로 정해진다. */
const PER_QUESTION = 200;
const BATCH = 100;

/** 질문과 거기 딸린 답변, 그림, 배정, 신고를 지운다. 누가 답을 쓰는 중이면 취소로 알린다. */
export async function deleteQuestion(ctx: MutationCtx, question: Doc<"questions">) {
  const { _id: questionId, assignmentId, answerId } = question;
  if (assignmentId) await withdraw(ctx, assignmentId);
  const assignments = await ctx.db
    .query("assignments")
    .withIndex("by_questionId_and_memberId", (q) => q.eq("questionId", questionId))
    .take(PER_QUESTION);
  for (const row of assignments) await ctx.db.delete("assignments", row._id);
  const reports = await ctx.db
    .query("reports")
    .withIndex("by_questionId_and_reporterId", (q) => q.eq("questionId", questionId))
    .take(PER_QUESTION);
  for (const row of reports) await ctx.db.delete("reports", row._id);
  const answer = answerId && (await ctx.db.get("answers", answerId));
  if (answer) {
    if (answer.drawingId) await ctx.db.delete("drawings", answer.drawingId);
    await ctx.db.delete("answers", answer._id);
  }
  await ctx.db.delete("questions", questionId);
}

/**
 * 회원의 기록을 지운다. 이어 쓰던 브라우저가 모두 끊기고 되돌릴 수 없다.
 * 양이 많은 질문과 답은 예약한 함수가 이어서 지운다.
 *
 * 남기는 것이 셋 있고, 모두 30일 뒤에 지워진다(maintenance.ts).
 * - 신고된 질문과 답: 피해 신고나 수사 요청에 답하려면 있어야 한다.
 * - 남의 질문에 준 답: 그 질문자가 받은 답이다. 모델 이름과 강점은 뗀다.
 * - 웃겼다고 누른 기록: 지우고 다시 눌러 랭킹을 올리는 것을 막는다.
 */
export async function eraseMember(ctx: MutationCtx, memberId: Id<"members">) {
  await dropSignals(ctx, memberId, () => true); // 일하던 중이면 맡은 질문을 다음 사람에게 넘긴다.

  const sessions = await ctx.db
    .query("sessions")
    .withIndex("by_memberId", (q) => q.eq("memberId", memberId))
    .take(500);
  for (const row of sessions) await ctx.db.delete("sessions", row._id);
  const codes = await ctx.db
    .query("transferCodes")
    .withIndex("by_memberId", (q) => q.eq("memberId", memberId))
    .take(10);
  for (const row of codes) await ctx.db.delete("transferCodes", row._id);
  const scores = await ctx.db
    .query("scores")
    .withIndex("by_memberId_and_week", (q) => q.eq("memberId", memberId))
    .take(100);
  for (const row of scores) await ctx.db.delete("scores", row._id);

  await ctx.db.delete("members", memberId);
  await ctx.scheduler.runAfter(0, internal.maintenance.eraseHistory, {
    memberId,
    questionsAfter: 0,
    answersAfter: 0,
  });
}

/** 지운 회원의 질문, 답, 크레딧 기록을 한 묶음 처리한다. 더 있으면 어디까지 했는지 돌려준다. */
export async function eraseHistoryBatch(
  ctx: MutationCtx,
  memberId: Id<"members">,
  { questionsAfter, answersAfter }: { questionsAfter: number; answersAfter: number },
) {
  const questions = await ctx.db
    .query("questions")
    .withIndex("by_askerId", (q) => q.eq("askerId", memberId).gt("_creationTime", questionsAfter))
    .take(BATCH);
  for (const question of questions) {
    const report = await ctx.db
      .query("reports")
      .withIndex("by_questionId_and_reporterId", (q) => q.eq("questionId", question._id))
      .first();
    if (!report) {
      await deleteQuestion(ctx, question);
      continue;
    }
    // 신고된 질문은 남기되, 아직 답을 기다리는 중이면 더 돌리지 않는다. 답을 받을 사람이 없다.
    await closeWithRefund(ctx, question, "cancelled");
    if (question.assignmentId) await withdraw(ctx, question.assignmentId);
  }

  const answers = await ctx.db
    .query("answers")
    .withIndex("by_memberId", (q) => q.eq("memberId", memberId).gt("_creationTime", answersAfter))
    .take(BATCH);
  for (const { _id } of answers) {
    await ctx.db.patch("answers", _id, { model: { name: null, strengths: [] } });
  }

  const ledger = await ctx.db
    .query("creditLedger")
    .withIndex("by_memberId", (q) => q.eq("memberId", memberId))
    .take(BATCH);
  for (const { _id } of ledger) await ctx.db.delete("creditLedger", _id);

  if (![questions, answers, ledger].some((rows) => rows.length === BATCH)) return null;
  return {
    questionsAfter: questions.at(-1)?._creationTime ?? questionsAfter,
    answersAfter: answers.at(-1)?._creationTime ?? answersAfter,
  };
}

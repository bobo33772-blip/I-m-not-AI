import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const questionStatus = v.union(
  v.literal("waiting"),
  v.literal("cancelled"),
  v.literal("expired"),
);

export default defineSchema({
  members: defineTable({
    credits: v.number(),
    ageConfirmedAt: v.number(),
  }),

  // 브라우저 하나가 세션 하나다. 이전 코드를 쓰면 여러 세션이 한 회원을 가리킨다.
  // 세션 값은 비밀번호와 같아서 해시만 저장한다.
  sessions: defineTable({
    tokenHash: v.string(),
    memberId: v.id("members"),
  }).index("by_tokenHash", ["tokenHash"]),

  questions: defineTable({
    askerId: v.id("members"),
    text: v.string(),
    status: questionStatus,
  }).index("by_askerId", ["askerId"]),

  creditLedger: defineTable({
    memberId: v.id("members"),
    questionId: v.union(v.id("questions"), v.null()),
    delta: v.number(),
    reason: v.union(
      v.literal("welcome"),
      v.literal("ask"),
      v.literal("cancelled"),
      v.literal("expired"),
    ),
  }).index("by_memberId", ["memberId"]),
});

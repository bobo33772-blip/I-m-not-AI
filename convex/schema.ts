import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { STRENGTHS } from "../lib/model";
import { REPORT_REASONS } from "../lib/rules";

/** waiting은 답변자를 찾는 중, assigned는 누군가 답을 쓰는 중이다. */
export const questionStatus = v.union(
  v.literal("waiting"),
  v.literal("assigned"),
  v.literal("answered"),
  v.literal("cancelled"),
  v.literal("expired"),
  // 답변자가 질문자를 걱정했다. 답 대신 상담 번호를 보여 준다.
  v.literal("worried"),
);

export const strength = v.object({
  name: v.union(...STRENGTHS.map((name) => v.literal(name))),
  stars: v.number(),
});

/** 이름을 비우면 null이다. 화면에서는 "이름 없는 모델"로 보인다. */
export const model = v.object({
  name: v.union(v.string(), v.null()),
  strengths: v.array(strength),
});

/** 그림의 획. points는 x, y를 번갈아 담은 16비트 정수다(lib/drawing.ts). */
export const stroke = v.object({ color: v.number(), size: v.number(), points: v.bytes() });

export const reportReason = v.union(...REPORT_REASONS.map((reason) => v.literal(reason)));

export default defineSchema({
  members: defineTable({
    credits: v.number(),
    ageConfirmedAt: v.number(),
    model: v.optional(model),
    answerCount: v.optional(v.number()),
    /** 웃겼다는 반응을 받은 횟수. 랭킹 점수와 달리 모두 센다. */
    laughCount: v.optional(v.number()),
    /** 신고가 쌓이면 이 시각까지 답변할 수 없다. */
    blockedUntil: v.optional(v.number()),
    /** 답하지 않고 끝낸 질문이 몇 번 이어졌는지. 답하면 0이 된다(model/matching.ts). */
    passes: v.optional(v.number()),
    /** 답하지 않은 질문이 많으면 이 시각까지 새 질문을 주지 않는다. */
    restUntil: v.optional(v.number()),
    /** 제한에 이의를 냈고 아직 운영자가 보지 않았다. */
    appealedAt: v.optional(v.number()),
    /** 마지막으로 크레딧이 바뀐 시각. 1년 동안 그대로면 지운다(maintenance.ts). */
    activeAt: v.optional(v.number()),
  })
    .index("by_appealedAt", ["appealedAt"])
    .index("by_activeAt", ["activeAt"]),

  // 운영자가 켜고 끄는 것. 한 줄뿐이고, 줄이 없으면 모두 켜져 있다(admin.ts).
  switches: defineTable({ drawing: v.boolean() }),

  // IP 주소를 알아볼 수 없게 바꾸는 열쇠. 한 줄뿐이다(model/limits.ts).
  networkKeys: defineTable({ key: v.string() }),

  // 브라우저 하나가 세션 하나다. 이전 코드를 쓰면 여러 세션이 한 회원을 가리킨다.
  // 세션 값은 비밀번호와 같아서 해시만 저장한다.
  sessions: defineTable({
    tokenHash: v.string(),
    memberId: v.id("members"),
    /** 이전 코드로 지금 회원에 이어진 시각. 없으면 처음부터 이 회원의 브라우저다. */
    linkedAt: v.optional(v.number()),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_memberId", ["memberId"]),

  // 10분 동안 한 번만 쓰는 이전 코드. 회원마다 하나고, 해시만 저장한다(transfer.ts).
  transferCodes: defineTable({
    codeHash: v.string(),
    memberId: v.id("members"),
    expiresAt: v.number(),
  })
    .index("by_codeHash", ["codeHash"])
    .index("by_memberId", ["memberId"]),

  questions: defineTable({
    askerId: v.id("members"),
    text: v.string(),
    status: questionStatus,
    /** assigned일 때만 있다. */
    assignmentId: v.optional(v.id("assignments")),
    /** answered일 때만 있다. */
    answerId: v.optional(v.id("answers")),
  })
    .index("by_askerId", ["askerId"])
    .index("by_status", ["status"]),

  // 일하러 온 답변자. 회원마다 하나다.
  waiters: defineTable({
    memberId: v.id("members"),
    state: v.union(v.literal("available"), v.literal("busy"), v.literal("paused")),
    /** 지금 상태가 된 시각. 오래 기다린 사람부터 질문을 받는다. */
    since: v.number(),
    assignmentId: v.union(v.id("assignments"), v.null()),
    notice: v.union(
      v.null(),
      v.literal("timeout"),
      v.literal("silent"),
      v.literal("cancelled"),
    ),
    /** 일을 시작한 곳. 주소가 아니라 바꾼 값이고, 질문을 받는 동안에만 둔다. */
    network: v.optional(v.string()),
  })
    .index("by_memberId", ["memberId"])
    .index("by_state_and_since", ["state", "since"]),

  // 접속 신호는 자주 바뀐다. waiters에 두면 신호마다 화면이 다시 계산되어서 나눴다.
  // 열린 화면마다 한 줄이다. 한 화면을 닫아도 다른 기기에서 하던 일은 남는다.
  signals: defineTable({
    memberId: v.id("members"),
    sessionId: v.id("sessions"),
    page: v.string(),
    lastSeen: v.number(),
  }).index("by_memberId_and_page", ["memberId", "page"]),

  assignments: defineTable({
    questionId: v.id("questions"),
    memberId: v.id("members"),
    deadline: v.number(),
    outcome: v.union(
      v.literal("active"),
      v.literal("answered"),
      v.literal("timeout"),
      v.literal("left"),
      v.literal("skipped"),
      v.literal("cancelled"),
      v.literal("worried"),
    ),
  }).index("by_questionId_and_memberId", ["questionId", "memberId"]),

  answers: defineTable({
    questionId: v.id("questions"),
    memberId: v.id("members"),
    /** 그림으로 답했으면 null이다. */
    text: v.union(v.string(), v.null()),
    drawingId: v.optional(v.id("drawings")),
    /** 답할 때의 모델. 나중에 이름을 바꿔도 이 답은 그대로다. */
    model,
    /** 질문자가 신고했다. 질문자 화면에서 숨긴다. */
    reported: v.boolean(),
    /** 질문자가 "웃겼슴다"를 눌렀다. */
    laughed: v.optional(v.boolean()),
    /** 그림의 해시. 같은 그림을 되풀이하는지 볼 때 그림을 다시 읽지 않게 한다. */
    drawingHash: v.optional(v.string()),
  }).index("by_memberId", ["memberId"]),

  // 그림은 최대 20KB쯤 된다. 채팅 목록을 읽을 때마다 같이 읽지 않게 나눴다.
  drawings: defineTable({ strokes: v.array(stroke) }),

  reports: defineTable({
    reporterId: v.id("members"),
    targetId: v.id("members"),
    questionId: v.id("questions"),
    kind: v.union(v.literal("answer"), v.literal("question")),
    reason: reportReason,
    /** 신고한 곳. 주소가 아니라 바꾼 값이다. */
    network: v.optional(v.string()),
    /** 운영자가 잘못된 신고로 보았다. 세지 않는다. */
    dismissed: v.optional(v.boolean()),
  })
    .index("by_targetId", ["targetId"])
    .index("by_questionId_and_reporterId", ["questionId", "reporterId"]),

  // 웃겼다는 반응. 같은 사람을 두 번 세지 않으려고 남긴다(model/scores.ts).
  laughs: defineTable({
    answererId: v.id("members"),
    askerId: v.id("members"),
    week: v.number(),
    /** 누른 곳. 주소가 아니라 바꾼 값이다. */
    network: v.string(),
  })
    .index("by_answererId_and_week_and_askerId", ["answererId", "week", "askerId"])
    .index("by_answererId_and_week_and_network", ["answererId", "week", "network"]),

  // 주간 랭킹. week는 lib/week.ts가 정한다.
  scores: defineTable({
    week: v.number(),
    memberId: v.id("members"),
    laughs: v.number(),
    model,
    listed: v.boolean(),
  })
    .index("by_memberId_and_week", ["memberId", "week"])
    .index("by_week_and_listed_and_laughs", ["week", "listed", "laughs"]),

  creditLedger: defineTable({
    memberId: v.id("members"),
    questionId: v.union(v.id("questions"), v.null()),
    delta: v.number(),
    reason: v.union(
      v.literal("welcome"),
      v.literal("ask"),
      v.literal("answer"),
      v.literal("cancelled"),
      v.literal("expired"),
      v.literal("worried"),
    ),
  }).index("by_memberId", ["memberId"]),
});

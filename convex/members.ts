import { v } from "convex/values";
import { withRetry } from "../lib/retry";
import { INITIAL_CREDITS } from "../lib/rules";
import { internal } from "./_generated/api";
import { action, internalMutation, mutation, query } from "./_generated/server";
import { eraseMember } from "./model/erase";
import { mayJoin } from "./model/limits";
import {
  eraseAfter,
  findMember,
  findSession,
  hashToken,
  linkedAt,
  requireSession,
  sessionsOf,
} from "./model/session";
import { checkHuman } from "./model/turnstile";
import { model } from "./schema";

/**
 * 첫 안내에서 만 14세 이상을 확인하고 시작한다. 여러 번 불러도 크레딧은 한 번만 준다.
 * 봇 확인은 Cloudflare에 물어봐야 해서 action이다. 회원은 join이 만든다.
 */
export const start = action({
  args: {
    session: v.string(),
    ageConfirmed: v.literal(true),
    /** 봇 확인 위젯이 준 값. 위젯을 쓰지 않는 곳에서는 없다. */
    proof: v.optional(v.string()),
  },
  returns: v.union(v.literal("ok"), v.literal("busy"), v.literal("bot")),
  handler: async (ctx, { session, proof }): Promise<"ok" | "busy" | "bot"> => {
    const seen = await checkHuman(proof);
    if (seen === "bot") return "bot";
    // 봇 확인 값은 한 번만 쓸 수 있어서 화면이 다시 보낼 수 없다. 여럿이 몰려 부딪치면 여기서 다시 한다.
    return await withRetry(() =>
      ctx.runMutation(internal.members.join, { session, checked: seen === "human" }),
    );
  },
});

export const join = internalMutation({
  args: { session: v.string(), checked: v.boolean() },
  returns: v.union(v.literal("ok"), v.literal("busy")),
  handler: async (ctx, { session, checked }) => {
    if (await findMember(ctx, session)) return "ok";
    if (!(await mayJoin(ctx, checked))) return "busy";
    const memberId = await ctx.db.insert("members", {
      credits: INITIAL_CREDITS,
      ageConfirmedAt: Date.now(),
      activeAt: Date.now(),
    });
    await ctx.db.insert("sessions", { tokenHash: await hashToken(session), memberId });
    await ctx.db.insert("creditLedger", {
      memberId,
      questionId: null,
      delta: INITIAL_CREDITS,
      reason: "welcome",
    });
    return "ok";
  },
});

/** 내 기록을 모두 지운다. 무엇이 남는지는 model/erase.ts에, 누가 기다리는지는 eraseAfter에 적었다. */
export const erase = mutation({
  args: { session: v.string() },
  returns: v.null(),
  handler: async (ctx, { session }) => {
    const current = await requireSession(ctx, session);
    const after = eraseAfter(current, await sessionsOf(ctx, current.memberId));
    if (after !== null && Date.now() < after) throw new Error("아직 지울 수 없습니다.");
    await eraseMember(ctx, current.memberId);
    return null;
  },
});

/** 설정 화면에 필요한 것. 아직 시작하지 않았으면 null이다. */
export const me = query({
  args: { session: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      credits: v.number(),
      model: v.union(model, v.null()),
      laughs: v.number(),
      answers: v.number(),
      /** 이어 쓰는 브라우저 수. 지금 브라우저도 센다. */
      devices: v.number(),
      /** 그중 지금 브라우저보다 나중에 이어져서 여기서 끊을 수 있는 수. */
      laterDevices: v.number(),
      /** 이 시각부터 여기서 모두 지울 수 있다. 바로 지울 수 있으면 null이다. */
      eraseAfter: v.union(v.number(), v.null()),
    }),
  ),
  handler: async (ctx, { session }) => {
    const current = await findSession(ctx, session);
    const member = current && (await ctx.db.get("members", current.memberId));
    if (!member) return null;
    const sessions = await sessionsOf(ctx, member._id);
    return {
      credits: member.credits,
      model: member.model ?? null,
      laughs: member.laughCount ?? 0,
      answers: member.answerCount ?? 0,
      devices: sessions.length,
      laterDevices: sessions.filter((s) => linkedAt(s) > linkedAt(current)).length,
      eraseAfter: eraseAfter(current, sessions),
    };
  },
});

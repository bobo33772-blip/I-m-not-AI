import { v } from "convex/values";
import { cleanCode, CODE_LENGTH, CODE_LETTERS, CODE_TTL_MS } from "../lib/transfer";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { mayMakeCode, mayUseCode } from "./model/limits";
import { endShift, findWaiter } from "./model/matching";
import { findSession, requireMember, sha256 } from "./model/session";

const hashCode = (code: string) => sha256(`transfer:${code}`);

function randomCode(): string {
  let code = "";
  // 나머지로 뽑으면 앞쪽 글자가 자주 나온다. 딱 나눠떨어지는 범위만 쓴다.
  const limit = 256 - (256 % CODE_LETTERS.length);
  while (code.length < CODE_LENGTH) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < limit) code += CODE_LETTERS[byte % CODE_LETTERS.length];
  }
  return code;
}

async function findCode(ctx: MutationCtx, memberId: Id<"members">) {
  return await ctx.db
    .query("transferCodes")
    .withIndex("by_memberId", (q) => q.eq("memberId", memberId))
    .unique();
}

/** 이전 코드를 만든다. 새로 만들면 전에 만든 코드는 못 쓴다. 코드는 해시만 저장한다. */
export const create = mutation({
  args: { session: v.string() },
  returns: v.union(v.null(), v.object({ code: v.string(), expiresAt: v.number() })),
  handler: async (ctx, { session }) => {
    const member = await requireMember(ctx, session);
    if (!(await mayMakeCode(ctx, member._id))) return null;
    const old = await findCode(ctx, member._id);
    if (old) await ctx.db.delete("transferCodes", old._id);
    const code = randomCode();
    const expiresAt = Date.now() + CODE_TTL_MS;
    const codeId = await ctx.db.insert("transferCodes", {
      codeHash: await hashCode(code),
      memberId: member._id,
      expiresAt,
    });
    await ctx.scheduler.runAt(expiresAt, internal.transfer.expire, { codeId });
    return { code, expiresAt };
  },
});

/** 이 브라우저를 코드의 주인에게 잇는다. 이 브라우저에 있던 크레딧은 합치지 않는다. */
export const redeem = mutation({
  args: { session: v.string(), code: v.string() },
  returns: v.union(
    v.literal("ok"),
    v.literal("invalid"),
    v.literal("same"),
    v.literal("too_many"),
  ),
  handler: async (ctx, { session, code }) => {
    const current = await findSession(ctx, session);
    if (!current) throw new Error("먼저 시작하기를 눌러 주세요.");
    if (!(await mayUseCode(ctx))) return "too_many";
    const codeHash = await hashCode(cleanCode(code));
    const found = await ctx.db
      .query("transferCodes")
      .withIndex("by_codeHash", (q) => q.eq("codeHash", codeHash))
      .unique();
    if (!found || found.expiresAt <= Date.now()) return "invalid";
    if (found.memberId === current.memberId) return "same";

    // 이 브라우저의 예전 회원이 질문을 맡고 있었으면 다른 사람에게 넘긴다.
    const waiter = await findWaiter(ctx, current.memberId);
    if (waiter) await endShift(ctx, waiter);
    await ctx.db.patch("sessions", current._id, { memberId: found.memberId });
    await ctx.db.delete("transferCodes", found._id);
    return "ok";
  },
});

/** 코드가 남의 손에 들어갔을 때 쓴다. 지금 브라우저만 남기고 모두 끊는다. */
export const disconnectOthers = mutation({
  args: { session: v.string() },
  returns: v.null(),
  handler: async (ctx, { session }) => {
    const current = await findSession(ctx, session);
    if (!current) throw new Error("먼저 시작하기를 눌러 주세요.");
    const sessions = await ctx.db
      .query("sessions")
      .withIndex("by_memberId", (q) => q.eq("memberId", current.memberId))
      .take(500);
    for (const s of sessions) if (s._id !== current._id) await ctx.db.delete("sessions", s._id);
    const code = await findCode(ctx, current.memberId);
    if (code) await ctx.db.delete("transferCodes", code._id);
    return null;
  },
});

export const expire = internalMutation({
  args: { codeId: v.id("transferCodes") },
  returns: v.null(),
  handler: async (ctx, { codeId }) => {
    if (await ctx.db.get("transferCodes", codeId)) await ctx.db.delete("transferCodes", codeId);
    return null;
  },
});

import { v } from "convex/values";
import { cleanCode, CODE_LENGTH, CODE_LETTERS, CODE_TTL_MS } from "../lib/transfer";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { mayMakeCode, mayUseCode } from "./model/limits";
import { dropSession } from "./model/matching";
import { linkedAt, requireMember, requireSession, sessionsOf, sha256 } from "./model/session";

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
    const current = await requireSession(ctx, session);
    if (!(await mayUseCode(ctx))) return "too_many";
    const codeHash = await hashCode(cleanCode(code));
    const found = await ctx.db
      .query("transferCodes")
      .withIndex("by_codeHash", (q) => q.eq("codeHash", codeHash))
      .unique();
    if (!found || found.expiresAt <= Date.now()) return "invalid";
    if (found.memberId === current.memberId) return "same";

    // 이 브라우저가 예전 회원으로 질문을 맡고 있었으면 다른 사람에게 넘긴다.
    await dropSession(ctx, current);
    await ctx.db.patch("sessions", current._id, {
      memberId: found.memberId,
      linkedAt: Date.now(),
    });
    await ctx.db.delete("transferCodes", found._id);
    return "ok";
  },
});

/**
 * 코드가 남의 손에 들어갔을 때 쓴다. 지금 브라우저보다 나중에 이어진 브라우저를 모두 끊는다.
 * 먼저 이어진 브라우저는 끊지 못한다. 끊을 수 있으면 코드를 받은 사람이 주인을 내쫓는다.
 */
export const disconnectLater = mutation({
  args: { session: v.string() },
  returns: v.null(),
  handler: async (ctx, { session }) => {
    const current = await requireSession(ctx, session);
    for (const s of await sessionsOf(ctx, current.memberId)) {
      if (linkedAt(s) <= linkedAt(current)) continue;
      await dropSession(ctx, s);
      await ctx.db.delete("sessions", s._id);
    }
    const code = await findCode(ctx, current.memberId);
    if (code) await ctx.db.delete("transferCodes", code._id);
    return null;
  },
});

/**
 * 이 브라우저만 빠져나온다. 남이 준 코드를 넣은 사람은 먼저 쓰던 쪽을 끊지 못하므로 스스로 나가야 한다.
 * 마지막 브라우저가 나가면 아무도 그 기록을 볼 수도 지울 수도 없어서 막는다.
 */
export const leave = mutation({
  args: { session: v.string() },
  returns: v.null(),
  handler: async (ctx, { session }) => {
    const current = await requireSession(ctx, session);
    if ((await sessionsOf(ctx, current.memberId)).length < 2) {
      throw new Error("다른 브라우저가 없어서 나갈 수 없습니다.");
    }
    await dropSession(ctx, current);
    await ctx.db.delete("sessions", current._id);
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

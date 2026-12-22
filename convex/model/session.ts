import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

const TOKEN = /^[0-9a-f]{64}$/;

export async function hashToken(token: string): Promise<string> {
  if (!TOKEN.test(token)) throw new Error("잘못된 세션입니다.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 세션의 주인. 회원 ID를 인자로 받지 않는다. 받으면 남의 ID로 부를 수 있다. */
export async function findMember(
  ctx: QueryCtx | MutationCtx,
  token: string,
): Promise<Doc<"members"> | null> {
  const tokenHash = await hashToken(token);
  const session = await ctx.db
    .query("sessions")
    .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
    .unique();
  return session && (await ctx.db.get("members", session.memberId));
}

export async function requireMember(ctx: QueryCtx | MutationCtx, token: string) {
  const member = await findMember(ctx, token);
  if (!member) throw new Error("먼저 시작하기를 눌러 주세요.");
  return member;
}

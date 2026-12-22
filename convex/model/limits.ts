import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { networkOf } from "../../lib/network";
import { components } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";
import { sha256 } from "./session";

/**
 * 도배 막기. 통신사와 학교는 여러 사람이 주소 하나를 같이 써서, 네트워크 제한은 넉넉하게 둔다.
 * 사이트 전체 제한은 두지 않는다. 한 명이 다 써 버리면 모두가 못 들어온다.
 * 네트워크 제한은 셋으로 나눠 센다. 교실에서 여럿이 동시에 누를 때 덜 부딪친다.
 */
const limiter = new RateLimiter(components.rateLimiter, {
  joinPerNetwork: { kind: "token bucket", rate: 60, period: HOUR, capacity: 30, shards: 3 },
  askPerNetwork: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 30, shards: 3 },
  askPerMember: { kind: "token bucket", rate: 6, period: MINUTE, capacity: 3 },
  worryPerNetwork: { kind: "token bucket", rate: 10, period: HOUR, capacity: 5 },
  makeCodePerMember: { kind: "token bucket", rate: 10, period: HOUR, capacity: 5 },
  useCodePerNetwork: { kind: "token bucket", rate: 20, period: HOUR, capacity: 10 },
});

/** 주소를 알아볼 수 없게 바꾸는 열쇠. 처음 쓸 때 한 번 만든다. */
async function networkKey(ctx: MutationCtx): Promise<string> {
  const saved = await ctx.db.query("networkKeys").first();
  if (saved) return saved.key;
  const key = [...crypto.getRandomValues(new Uint8Array(32))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  await ctx.db.insert("networkKeys", { key });
  return key;
}

/** 요청이 온 네트워크. IP 주소 자체는 저장하지 않고 바꾼 값만 쓴다. */
export async function callerNetwork(ctx: MutationCtx): Promise<string> {
  const { ip } = await ctx.meta.getRequestMetadata();
  return (await sha256(`${await networkKey(ctx)}:${networkOf(ip)}`)).slice(0, 32);
}

export async function mayJoin(ctx: MutationCtx): Promise<boolean> {
  return (await limiter.limit(ctx, "joinPerNetwork", { key: await callerNetwork(ctx) })).ok;
}

export async function mayAsk(ctx: MutationCtx, memberId: string): Promise<boolean> {
  if (!(await limiter.limit(ctx, "askPerMember", { key: memberId })).ok) return false;
  return (await limiter.limit(ctx, "askPerNetwork", { key: await callerNetwork(ctx) })).ok;
}

/** "위험해 보여요"는 질문을 닫는다. 장난으로 남의 질문을 계속 닫지 못하게 센다. */
export async function mayWorry(ctx: MutationCtx): Promise<boolean> {
  return (await limiter.limit(ctx, "worryPerNetwork", { key: await callerNetwork(ctx) })).ok;
}

export async function mayMakeCode(ctx: MutationCtx, memberId: string): Promise<boolean> {
  return (await limiter.limit(ctx, "makeCodePerMember", { key: memberId })).ok;
}

/** 이전 코드를 마구 넣어 맞히지 못하게 한다. */
export async function mayUseCode(ctx: MutationCtx): Promise<boolean> {
  return (await limiter.limit(ctx, "useCodePerNetwork", { key: await callerNetwork(ctx) })).ok;
}

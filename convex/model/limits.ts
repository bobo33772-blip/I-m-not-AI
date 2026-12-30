import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { networkOf } from "../../lib/network";
import { components } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";
import { sha256 } from "./session";
import { asksCloudflare } from "./turnstile";

/**
 * 도배 막기. 통신사와 학교는 여러 사람이 주소 하나를 같이 써서, 네트워크 제한은 넉넉하게 둔다.
 * 사이트 전체 제한은 두지 않는다. 한 명이 다 써 버리면 모두가 못 들어온다.
 * 네트워크 제한은 여러 칸으로 나눠 센다(shards). 여럿이 동시에 누를 때 덜 부딪친다.
 * 이름에 Checked가 붙은 것은 봇 확인을 켰을 때 쓴다. 사람인 것을 봤으니 더 많이 받는다.
 */
const limiter = new RateLimiter(components.rateLimiter, {
  joinPerNetwork: { kind: "token bucket", rate: 60, period: HOUR, capacity: 30, shards: 3 },
  joinPerNetworkChecked: {
    kind: "token bucket",
    rate: 1200,
    period: HOUR,
    capacity: 300,
    shards: 20,
  },
  askPerNetwork: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 30, shards: 3 },
  askPerNetworkChecked: {
    kind: "token bucket",
    rate: 300,
    period: MINUTE,
    capacity: 300,
    shards: 20,
  },
  askPerMember: { kind: "token bucket", rate: 6, period: MINUTE, capacity: 3 },
  passPerNetwork: { kind: "token bucket", rate: 120, period: HOUR, capacity: 60, shards: 3 },
  passPerNetworkChecked: {
    kind: "token bucket",
    rate: 1200,
    period: HOUR,
    capacity: 300,
    shards: 20,
  },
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

/** checked는 이 사람이 봇 확인을 통과했는지다. 확인하지 못했으면 켜기 전과 똑같이 센다. */
export async function mayJoin(ctx: MutationCtx, checked: boolean): Promise<boolean> {
  const limit = checked ? "joinPerNetworkChecked" : "joinPerNetwork";
  return (await limiter.limit(ctx, limit, { key: await callerNetwork(ctx) })).ok;
}

export async function mayAsk(ctx: MutationCtx, memberId: string): Promise<boolean> {
  if (!(await limiter.limit(ctx, "askPerMember", { key: memberId })).ok) return false;
  // 확인 없이 들어온 사람이 섞여도 된다. 그 수는 mayJoin이 막고, 질문마다 크레딧이 든다.
  const limit = asksCloudflare() ? "askPerNetworkChecked" : "askPerNetwork";
  return (await limiter.limit(ctx, limit, { key: await callerNetwork(ctx) })).ok;
}

/** 답하지 않고 질문만 모으는 것을 막는다. 회원을 새로 만들어 가며 모아도 여기서 걸린다. */
export async function mayPass(ctx: MutationCtx, network: string): Promise<boolean> {
  const limit = asksCloudflare() ? "passPerNetworkChecked" : "passPerNetwork";
  return (await limiter.limit(ctx, limit, { key: network })).ok;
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

// @vitest-environment edge-runtime
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { ANSWER_WAIT_MS } from "../lib/rules";

const modules = import.meta.glob("../convex/**/*.ts");
const A = "a".repeat(64);
const B = "b".repeat(64);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  for (const session of [A, B]) await t.mutation(api.members.start, { session, ageConfirmed: true });
  const ask = (text: string, session = A, piiConfirmed = false) =>
    t.mutation(api.chat.ask, { session, text, piiConfirmed });
  const state = async (session = A) => (await t.query(api.chat.state, { session }))!;
  return { t, ask, state };
}

describe("세션", () => {
  it("시작 전에는 상태가 없고 질문할 수 없다", async () => {
    const t = convexTest(schema, modules);
  rateLimiter.register(t);
    expect(await t.query(api.chat.state, { session: A })).toBeNull();
    await expect(t.mutation(api.chat.ask, { session: A, text: "안녕", piiConfirmed: false })).rejects.toThrow();
  });
  it("다시 시작해도 크레딧을 더 주지 않는다", async () => {
    const { t, ask, state } = await setup();
    await ask("하나");
    await t.mutation(api.members.start, { session: A, ageConfirmed: true });
    expect((await state()).credits).toBe(2);
  });
  it("짧거나 이상한 세션 값은 받지 않는다", async () => {
    const { t } = await setup();
    await expect(t.query(api.chat.state, { session: "1234" })).rejects.toThrow();
  });
  it("세션 원문은 저장하지 않는다", async () => {
    const { t } = await setup();
    const rows = await t.run((ctx) => ctx.db.query("sessions").take(10));
    expect(JSON.stringify(rows)).not.toContain(A);
  });
});

describe("크레딧", () => {
  it("3개를 쓰면 네 번째는 막힌다", async () => {
    const { ask, state } = await setup();
    expect(await ask("하나")).toEqual({ ok: true, creditsLeft: 2 });
    await ask("둘");
    await ask("셋");
    expect(await ask("넷")).toEqual({ ok: false, reason: "no_credit" });
    expect((await state()).questions.map((q) => q.text)).toEqual(["하나", "둘", "셋"]);
  });
  it("막힌 질문은 차감하지도 저장하지도 않는다", async () => {
    const { t, ask, state } = await setup();
    for (const text of ["죽고 싶어", "씨발", "010-1234-5678"]) expect((await ask(text)).ok).toBe(false);
    expect((await state()).credits).toBe(3);
    expect(await t.run((ctx) => ctx.db.query("questions").take(10))).toEqual([]);
  });
  it("취소하면 한 번만 돌려주고, 10분 뒤에도 더 주지 않는다", async () => {
    const { t, ask, state } = await setup();
    await ask("하나");
    const { id } = (await state()).questions[0];
    await t.mutation(api.chat.cancel, { session: A, questionId: id });
    await t.mutation(api.chat.cancel, { session: A, questionId: id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await state()).toMatchObject({ credits: 3, questions: [{ status: "cancelled" }] });
  });
  it("10분이 지나면 돌려준다", async () => {
    const { t, ask, state } = await setup();
    await ask("하나");
    await vi.advanceTimersByTimeAsync(ANSWER_WAIT_MS - 1000);
    await t.finishInProgressScheduledFunctions();
    expect((await state()).credits).toBe(2);
    // convex-test의 가짜 시계에서는 정각이 아니라 1ms 뒤에 실행된다.
    await vi.advanceTimersByTimeAsync(1001);
    await t.finishInProgressScheduledFunctions();
    expect(await state()).toMatchObject({ credits: 3, questions: [{ status: "expired" }] });
  });
  it("잔액은 항상 기록의 합과 같다", async () => {
    const { t, ask, state } = await setup();
    await ask("하나");
    await ask("둘");
    await t.mutation(api.chat.cancel, { session: A, questionId: (await state()).questions[0].id });
    await t.run(async (ctx) => {
      for (const m of await ctx.db.query("members").take(10)) {
        const rows = await ctx.db.query("creditLedger").withIndex("by_memberId", (q) => q.eq("memberId", m._id)).take(50);
        expect(rows.reduce((sum, r) => sum + r.delta, 0)).toBe(m.credits);
      }
    });
  });
});

describe("권한", () => {
  it("남의 질문은 볼 수도 취소할 수도 없다", async () => {
    const { t, ask, state } = await setup();
    await ask("비밀 질문");
    const { id } = (await state()).questions[0];
    expect((await state(B)).questions).toEqual([]);
    await expect(t.mutation(api.chat.cancel, { session: B, questionId: id })).rejects.toThrow();
    expect((await state()).questions[0].status).toBe("waiting");
  });
});

it("30일이 지난 질문만 지운다", async () => {
  const { t, ask, state } = await setup();
  await ask("옛날 질문");
  vi.setSystemTime(Date.now() + 31 * 24 * 60 * 60 * 1000);
  await ask("새 질문");
  await t.mutation(internal.maintenance.purgeOldQuestions, {});
  expect((await state()).questions.map((q) => q.text)).toEqual(["새 질문"]);
});

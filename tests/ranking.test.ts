// @vitest-environment edge-runtime
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import type { Model } from "../lib/model";
import { CODE_TTL_MS } from "../lib/transfer";
import { weekOf } from "../lib/week";

const modules = import.meta.glob("../convex/**/*.ts");
const model = (name: string | null): Model => ({
  name,
  strengths: [
    { name: "공감", stars: 5 },
    { name: "드립", stars: 4 },
    { name: "논리", stars: 3 },
  ],
});
const DAY = 24 * 60 * 60 * 1000;
const WEDNESDAY = Date.parse("2026-12-23T12:00:00+09:00");

beforeEach(() => void vi.useFakeTimers({ now: WEDNESDAY }));
afterEach(() => void vi.useRealTimers());

function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  let n = 0;
  async function pass(ms: number) {
    await vi.advanceTimersByTimeAsync(ms + 1);
    await t.finishInProgressScheduledFunctions();
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
  }
  async function person(ip = `203.0.113.${++n}`) {
    const session = (++n).toString(16).padStart(64, "0");
    const from = t.withRequestMetadata({ ip });
    await from.mutation(api.members.start, { session, ageConfirmed: true });
    return {
      session,
      from,
      me: () => t.query(api.members.me, { session }),
      chat: async () => (await t.query(api.chat.state, { session }))!,
      last: async () => (await t.query(api.chat.state, { session }))!.questions.at(-1)!,
      laugh: async () => {
        const { questions } = (await t.query(api.chat.state, { session }))!;
        await from.mutation(api.chat.laugh, { session, questionId: questions.at(-1)!.id });
      },
    };
  }
  type Person = Awaited<ReturnType<typeof person>>;
  async function worker(name: string | null = "상자1호") {
    const p = await person();
    await t.mutation(api.work.saveModel, { session: p.session, model: model(name) });
    return p;
  }
  /** asker가 묻고 to가 답한다. 답하는 사람만 일하고 있다. */
  async function talk(asker: Person, to: Person) {
    await to.from.mutation(api.work.clockIn, { session: to.session, page: "1" });
    await asker.from.mutation(api.chat.ask, {
      session: asker.session,
      text: "질문",
      piiConfirmed: false,
    });
    await pass(0);
    const job = (await t.query(api.work.state, { session: to.session }))!.job!;
    const args = { session: to.session, assignmentId: job.id, content: { text: `답변 ${++n}` } };
    expect(await to.from.mutation(api.work.answer, args)).toBe("ok");
    await to.from.mutation(api.work.clockOut, { session: to.session });
    await pass(0);
  }
  const top = (week = weekOf(Date.now())) => t.query(api.ranking.top, { week });
  const names = async (week?: number) => (await top(week)).map((r) => [r.model.name, r.laughs]);
  return { t, person, worker, talk, top, names, pass };
}

describe("웃겼슴다", () => {
  it("한 답에 한 번만 세고, 답변자는 횟수만 안다", async () => {
    const { t, person, worker, talk } = setup();
    const [asker, a] = [await person(), await worker()];
    await talk(asker, a);
    expect((await asker.last()).answer).toMatchObject({ laughed: false });
    await asker.laugh();
    await asker.laugh();
    expect((await asker.last()).answer).toMatchObject({ laughed: true });
    const state = await t.query(api.work.state, { session: a.session });
    expect(state).toMatchObject({ laughs: 1, job: null });
    expect(JSON.stringify(state)).not.toContain("질문");
  });

  it("남의 질문과 신고한 답에는 누를 수 없다", async () => {
    const { t, person, worker, talk } = setup();
    const [asker, other, a] = [await person(), await person(), await worker()];
    await talk(asker, a);
    const questionId = (await asker.last()).id;
    await expect(
      t.mutation(api.chat.laugh, { session: other.session, questionId }),
    ).rejects.toThrow();
    const reason = "욕설, 혐오" as const;
    await asker.from.mutation(api.chat.reportAnswer, { session: asker.session, questionId, reason });
    await asker.laugh();
    expect((await a.me())!.laughs).toBe(0);
  });
});

describe("랭킹", () => {
  it("웃긴 사람 수로 줄을 세운다", async () => {
    const { t, person, worker, talk, names, top } = setup();
    const [a, b] = [await worker("일등"), await worker("이등")];
    for (const [to, count] of [[b, 1], [a, 2]] as const) {
      for (let i = 0; i < count; i++) {
        const asker = await person();
        await talk(asker, to);
        await asker.laugh();
      }
    }
    expect(await names()).toEqual([["일등", 2], ["이등", 1]]);
    const mine = await t.query(api.ranking.mine, {
      session: a.session,
      week: weekOf(Date.now()),
    });
    expect(mine).toEqual({ id: (await top())[0].id, laughs: 2, listed: true });
  });

  it("같은 사람이나 같은 네트워크가 여러 번 눌러도 점수는 1이다. 받은 횟수는 모두 센다", async () => {
    const { person, worker, talk, names } = setup();
    const a = await worker("상자1호");
    const asker = await person("198.51.100.7");
    const fake = await person("198.51.100.7");
    for (const p of [asker, asker, fake]) {
      await talk(p, a);
      await p.laugh();
    }
    expect(await names()).toEqual([["상자1호", 1]]);
    expect((await a.me())!.laughs).toBe(3);
  });

  it("이름이 없으면 빠지고, 이름을 바꾸면 바로 바뀐다", async () => {
    const { t, person, worker, talk, names } = setup();
    const [asker, a] = [await person(), await worker(null)];
    await talk(asker, a);
    await asker.laugh();
    expect(await names()).toEqual([]);
    await t.mutation(api.work.saveModel, { session: a.session, model: model("새 이름") });
    expect(await names()).toEqual([["새 이름", 1]]);
  });

  it("답변이 막히면 빠지고, 이의가 받아들여지면 돌아온다", async () => {
    const { t, person, worker, talk, names } = setup();
    const a = await worker("상자1호");
    const askers = [await person(), await person(), await person(), await person()];
    for (const p of askers) await talk(p, a);
    await askers[3].laugh();
    expect(await names()).toHaveLength(1);
    for (const p of askers.slice(0, 3)) {
      const questionId = (await p.last()).id;
      await p.from.mutation(api.chat.reportAnswer, {
        session: p.session,
        questionId,
        reason: "욕설, 혐오",
      });
    }
    expect(await names()).toEqual([]);
    await t.mutation(api.work.appeal, { session: a.session });
    const [{ memberId }] = await t.query(internal.admin.appeals, {});
    await t.mutation(internal.admin.resolveAppeal, { memberId, accept: true });
    expect(await names()).toHaveLength(1);
  });

  it("월요일에 새로 시작하고 지난주는 남는다. 30일이 지나면 지운다", async () => {
    const { t, person, worker, talk, names, pass } = setup();
    const [asker, a] = [await person(), await worker()];
    await talk(asker, a);
    await asker.laugh();
    const week = weekOf(Date.now());
    vi.setSystemTime(WEDNESDAY + 7 * DAY);
    expect(await names()).toEqual([]);
    expect(await names(week)).toHaveLength(1);
    await talk(asker, a);
    await asker.laugh();
    expect(await names()).toEqual([["상자1호", 1]]);

    vi.setSystemTime(WEDNESDAY + 31 * DAY);
    await t.mutation(internal.maintenance.purgeOldScores, {});
    await pass(0);
    expect(await names(week)).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("laughs").take(9))).toHaveLength(1);
  });
});

it("같은 답을 되풀이하면 막는다", async () => {
  const { t, person, worker, pass } = setup();
  const [asker, a] = [await person(), await worker()];
  await t.mutation(api.work.clockIn, { session: a.session, page: "1" });
  const answer = async (text: string) => {
    const job = (await t.query(api.work.state, { session: a.session }))!.job!;
    const args = { session: a.session, assignmentId: job.id, content: { text } };
    const result = await t.mutation(api.work.answer, args);
    await pass(0);
    return result;
  };
  for (const text of ["하나", "둘"]) {
    await asker.from.mutation(api.chat.ask, { session: asker.session, text, piiConfirmed: false });
  }
  await pass(0);
  expect(await answer("그건 비밀임다")).toBe("ok");
  expect(await answer("그건, 비밀임다!!")).toBe("repeat");
  expect((await a.me())!.credits).toBe(4);
  expect(await answer("그건 말할 수 없슴다")).toBe("ok");
});

describe("이전 코드", () => {
  const make = async (t: ReturnType<typeof setup>["t"], session: string) =>
    (await t.mutation(api.transfer.create, { session }))!.code;

  it("다른 기기에서 넣으면 같은 회원이 된다. 크레딧은 합치지 않고, 코드는 한 번만 쓴다", async () => {
    const { t, person, worker } = setup();
    const [old, fresh, thief] = [await worker("이사하는상자"), await person(), await person()];
    const code = await make(t, old.session);
    expect(JSON.stringify(await t.run((ctx) => ctx.db.query("transferCodes").take(5)))).not.toContain(
      code,
    );
    const typed = `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase();
    expect(await fresh.from.mutation(api.transfer.redeem, { session: fresh.session, code: typed })).toBe("ok");
    expect(await fresh.me()).toMatchObject({
      credits: 3,
      devices: 2,
      model: { name: "이사하는상자" },
    });
    expect(await thief.from.mutation(api.transfer.redeem, { session: thief.session, code })).toBe("invalid");
  });

  it("10분이 지나거나 새 코드를 만들면 전 코드는 못 쓴다", async () => {
    const { t, person, pass } = setup();
    const [old, fresh] = [await person(), await person()];
    const redeem = (code: string) =>
      fresh.from.mutation(api.transfer.redeem, { session: fresh.session, code });
    const first = await make(t, old.session);
    const second = await make(t, old.session);
    expect(await redeem(first)).toBe("invalid");
    await pass(CODE_TTL_MS);
    expect(await redeem(second)).toBe("invalid");
    expect(await t.run((ctx) => ctx.db.query("transferCodes").take(5))).toEqual([]);
  });

  it("자기 코드를 자기가 넣으면 코드를 쓰지 않는다", async () => {
    const { t, person } = setup();
    const [old, fresh] = [await person(), await person()];
    const code = await make(t, old.session);
    expect(await t.mutation(api.transfer.redeem, { session: old.session, code })).toBe("same");
    expect(await t.mutation(api.transfer.redeem, { session: fresh.session, code })).toBe("ok");
  });

  it("마구 넣으면 막는다", async () => {
    const { person } = setup();
    const p = await person();
    const tries = [];
    for (let i = 0; i < 11; i++) {
      const args = { session: p.session, code: `AAAA222${i % 10}` };
      tries.push(await p.from.mutation(api.transfer.redeem, args));
    }
    expect(tries.slice(0, 10)).toEqual(Array(10).fill("invalid"));
    expect(tries[10]).toBe("too_many");
  });

  it("일하던 브라우저를 옮기면 맡은 질문은 다른 사람에게 간다", async () => {
    const { t, person, worker, pass } = setup();
    const [asker, old, busy] = [await person(), await person(), await worker()];
    await t.mutation(api.work.clockIn, { session: busy.session, page: "1" });
    await asker.from.mutation(api.chat.ask, {
      session: asker.session,
      text: "질문",
      piiConfirmed: false,
    });
    await pass(0);
    expect((await asker.last()).status).toBe("assigned");
    const code = await make(t, old.session);
    await t.mutation(api.transfer.redeem, { session: busy.session, code });
    expect((await asker.last()).status).toBe("waiting");
  });

  it("다른 기기를 끊으면 그 기기는 처음 온 사람이 된다", async () => {
    const { t, person } = setup();
    const [old, fresh] = [await person(), await person()];
    const code = await make(t, old.session);
    await t.mutation(api.transfer.redeem, { session: fresh.session, code });
    const extra = await make(t, old.session);
    await t.mutation(api.transfer.disconnectOthers, { session: old.session });
    expect(await old.me()).toMatchObject({ devices: 1 });
    expect(await fresh.me()).toBeNull();
    const late = await person();
    expect(await t.mutation(api.transfer.redeem, { session: late.session, code: extra })).toBe("invalid");
  });
});

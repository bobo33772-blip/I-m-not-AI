// @vitest-environment edge-runtime
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import type { Model } from "../lib/model";
import { LEAVE_GRACE_MS } from "../lib/rules";
import { CODE_TTL_MS, ERASE_WAIT_MS } from "../lib/transfer";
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
    await from.action(api.members.start, { session, ageConfirmed: true });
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

  it("이름을 비우거나 답변이 막히면 지난주 랭킹에서도 빠진다", async () => {
    const { t, person, worker, talk, names } = setup();
    const [asker, a, b] = [await person(), await worker("본명"), await worker("막힐상자")];
    for (const to of [a, b]) {
      await talk(asker, to);
      await asker.laugh();
    }
    const week = weekOf(Date.now());
    vi.setSystemTime(WEDNESDAY + 7 * DAY);
    expect(await names(week)).toHaveLength(2);
    // 보이지 않는 글자만 넣은 이름도 비운 것이다.
    for (const name of [null, "\u3164\u3164"]) {
      await t.mutation(api.work.saveModel, { session: a.session, model: model("본명") });
      expect(await names(week)).toHaveLength(2);
      await t.mutation(api.work.saveModel, { session: a.session, model: model(name) });
      expect(await names(week)).toEqual([["막힐상자", 1]]);
    }
    for (let i = 0; i < 3; i++) {
      const p = await person();
      await talk(p, b);
      const args = { session: p.session, questionId: (await p.last()).id, reason: "욕설, 혐오" as const };
      await p.from.mutation(api.chat.reportAnswer, args);
    }
    expect(await names(week)).toEqual([]);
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
    await t.mutation(internal.maintenance.purgeOldRecords, {});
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

  /** other를 owner와 같은 회원으로 잇는다. */
  async function link(t: ReturnType<typeof setup>["t"], owner: string, other: string) {
    const code = await make(t, owner);
    expect(await t.mutation(api.transfer.redeem, { session: other, code })).toBe("ok");
  }
  const signal = (t: ReturnType<typeof setup>["t"], session: string, page: string) =>
    t.mutation(api.work.signal, { session, page });
  const phase = async (t: ReturnType<typeof setup>["t"], session: string) =>
    (await t.query(api.work.state, { session }))?.phase;

  it("다른 기기를 끊으면 그 기기는 처음 온 사람이 된다", async () => {
    const { t, person } = setup();
    const [old, fresh] = [await person(), await person()];
    await link(t, old.session, fresh.session);
    expect(await old.me()).toMatchObject({ devices: 2, laterDevices: 1 });
    const extra = await make(t, old.session);
    await t.mutation(api.transfer.disconnectLater, { session: old.session });
    expect(await old.me()).toMatchObject({ devices: 1, laterDevices: 0 });
    expect(await fresh.me()).toBeNull();
    const late = await person();
    expect(await t.mutation(api.transfer.redeem, { session: late.session, code: extra })).toBe("invalid");
  });

  it("코드로 들어온 브라우저는 먼저 쓰던 브라우저를 끊지 못한다", async () => {
    const { t, person, pass } = setup();
    // 코드를 받은 쪽이 서비스를 더 일찍 쓰기 시작했어도 마찬가지다.
    const thief = await person();
    await pass(1000);
    const [owner, accomplice] = [await person(), await person()];
    await pass(1000);
    await link(t, owner.session, thief.session);
    await pass(1000);
    await link(t, thief.session, accomplice.session);
    expect(await thief.me()).toMatchObject({ devices: 3, laterDevices: 1 });
    await t.mutation(api.transfer.disconnectLater, { session: thief.session });
    expect(await owner.me()).toMatchObject({ devices: 2, laterDevices: 1 });
    // 주인은 언제든 되찾는다.
    await t.mutation(api.transfer.disconnectLater, { session: owner.session });
    expect(await thief.me()).toBeNull();
    expect(await owner.me()).toMatchObject({ devices: 1 });
  });

  it("남의 코드를 넣은 사람은 스스로 나갈 수 있고, 그 뒤 질문은 보이지 않는다", async () => {
    const { t, person } = setup();
    const [bait, victim] = [await person(), await person()];
    const ask = (text: string) =>
      victim.from.mutation(api.chat.ask, { session: victim.session, text, piiConfirmed: false });
    const seen = async () =>
      (await t.query(api.chat.state, { session: bait.session }))!.questions.map((q) => q.text);
    await link(t, bait.session, victim.session);
    await ask("속은 채로 한 질문");
    await t.mutation(api.transfer.leave, { session: victim.session });
    expect(await victim.me()).toBeNull();
    expect(await bait.me()).toMatchObject({ devices: 1 });
    await victim.from.action(api.members.start, { session: victim.session, ageConfirmed: true });
    await ask("나온 뒤에 한 질문");
    expect(await seen()).toEqual(["속은 채로 한 질문"]);
  });

  it("마지막 브라우저는 나갈 수 없다", async () => {
    const { t, person } = setup();
    const only = await person();
    await expect(t.mutation(api.transfer.leave, { session: only.session })).rejects.toThrow("나갈 수 없");
    expect(await only.me()).toMatchObject({ devices: 1 });
  });

  it("코드로 들어온 브라우저는 하루가 지나야 모두 지울 수 있다", async () => {
    const { t, person, pass } = setup();
    // 코드를 받은 쪽이 서비스를 더 일찍 쓰기 시작했어도 마찬가지다.
    const thief = await person();
    await pass(1000);
    const owner = await person();
    await pass(1000);
    await link(t, owner.session, thief.session);
    const erase = (session: string) => t.mutation(api.members.erase, { session });
    expect((await owner.me())!.eraseAfter).toBeNull();
    expect((await thief.me())!.eraseAfter).toBeGreaterThan(Date.now());
    await expect(erase(thief.session)).rejects.toThrow("아직");
    await pass(ERASE_WAIT_MS - 1000);
    await expect(erase(thief.session)).rejects.toThrow("아직");
    expect(await owner.me()).not.toBeNull();
    await pass(1000);
    await erase(thief.session);
    expect(await owner.me()).toBeNull();
  });

  it("먼저 쓰던 브라우저는 바로 지우고, 그것이 나가면 남은 쪽도 바로 지운다", async () => {
    const { t, person, pass } = setup();
    const [first, later] = [await person(), await person()];
    await pass(1000);
    await link(t, first.session, later.session);
    await t.mutation(api.transfer.leave, { session: first.session });
    expect((await later.me())!.eraseAfter).toBeNull();
    await t.mutation(api.members.erase, { session: later.session });
    expect(await later.me()).toBeNull();
  });

  it("끊은 기기가 받아 둔 질문은 바로 넘어가고, 빈자리로 새 질문이 가지 않는다", async () => {
    const { t, person, worker, pass } = setup();
    const [phone, laptop, asker] = [await worker(), await person(), await person()];
    await link(t, phone.session, laptop.session);
    await t.mutation(api.work.clockIn, { session: laptop.session, page: "laptop" });
    const ask = { session: asker.session, text: "질문", piiConfirmed: false };
    await asker.from.mutation(api.chat.ask, ask);
    await pass(0);
    expect((await asker.last()).status).toBe("assigned");
    await t.mutation(api.transfer.disconnectLater, { session: phone.session });
    await pass(0);
    expect((await asker.last()).status).toBe("waiting");
    expect(await phase(t, phone.session)).toBe("off");
  });

  it("다른 기기를 끊어도 이 브라우저에서 하던 일은 남는다", async () => {
    const { t, person, worker, pass } = setup();
    const [laptop, phone] = [await worker(), await person()];
    await link(t, laptop.session, phone.session);
    await t.mutation(api.work.clockIn, { session: laptop.session, page: "laptop" });
    await signal(t, phone.session, "phone");
    await t.mutation(api.transfer.disconnectLater, { session: laptop.session });
    await pass(0);
    expect(await phase(t, laptop.session)).toBe("available");
  });

  it("한 기기에서 화면을 닫아도 다른 기기에서 쓰던 답은 남는다. 모두 닫으면 넘어간다", async () => {
    const { t, person, worker, pass } = setup();
    const [laptop, phone, asker] = [await worker(), await person(), await person()];
    await link(t, laptop.session, phone.session);
    await t.mutation(api.work.clockIn, { session: laptop.session, page: "laptop" });
    const ask = { session: asker.session, text: "질문", piiConfirmed: false };
    await asker.from.mutation(api.chat.ask, ask);
    await pass(0);
    await signal(t, phone.session, "phone");
    await t.mutation(api.work.leaving, { session: phone.session, page: "phone" });
    await pass(LEAVE_GRACE_MS);
    expect((await asker.last()).status).toBe("assigned");
    expect(await phase(t, laptop.session)).toBe("busy");
    await t.mutation(api.work.leaving, { session: laptop.session, page: "laptop" });
    await pass(LEAVE_GRACE_MS);
    expect((await asker.last()).status).toBe("waiting");
    expect(await t.run((ctx) => ctx.db.query("signals").take(5))).toEqual([]);
  });

  it("같은 회원의 다른 기기가 일하는 중이면, 이 브라우저만 옮겨 가도 그 일은 남는다", async () => {
    const { t, person, worker, pass } = setup();
    const [laptop, phone, other] = [await worker(), await person(), await person()];
    await link(t, laptop.session, phone.session);
    await t.mutation(api.work.clockIn, { session: laptop.session, page: "laptop" });
    await signal(t, phone.session, "phone");
    await link(t, other.session, phone.session);
    await pass(0);
    expect(await phase(t, laptop.session)).toBe("available");
  });

  it("화면을 아무리 많이 열어도 신호 줄은 몇 개만 남는다", async () => {
    const { t, worker } = setup();
    const a = await worker();
    await t.mutation(api.work.clockIn, { session: a.session, page: "0" });
    for (let i = 1; i < 30; i++) await signal(t, a.session, `${i}`);
    expect((await t.run((ctx) => ctx.db.query("signals").take(50))).length).toBeLessThanOrEqual(10);
    expect(await phase(t, a.session)).toBe("available");
  });
});

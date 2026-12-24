// @vitest-environment edge-runtime
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { pack, unpack, type Stroke } from "../lib/drawing";
import type { Model } from "../lib/model";
import { ANSWER_LIMIT_MS, ANSWER_WAIT_MS, LEAVE_GRACE_MS, SILENT_AFTER_MS } from "../lib/rules";

const modules = import.meta.glob("../convex/**/*.ts");
const MODEL: Model = {
  name: "상자1호",
  strengths: [
    { name: "공감", stars: 5 },
    { name: "드립", stars: 4 },
    { name: "논리", stars: 3 },
  ],
};
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  let n = 0;
  /** 서버 함수를 부르고, 뒤이어 예약된 짝짓기까지 끝낸다. */
  const act = (async (...args: Parameters<typeof t.mutation>) => {
    const result = await (t.mutation as (...a: unknown[]) => Promise<unknown>)(...args);
    await pass(0);
    return result;
  }) as unknown as typeof t.mutation;
  /** ip를 주지 않으면 사람마다 다른 곳에서 접속한다. */
  async function person(ip?: string) {
    const session = (++n).toString(16).padStart(64, "0");
    const from = t.withRequestMetadata({ ip: ip ?? `203.0.113.${n}` });
    const act = (async (...args: Parameters<typeof t.mutation>) => {
      const result = await (from.mutation as (...a: unknown[]) => Promise<unknown>)(...args);
      await pass(0);
      return result;
    }) as unknown as typeof t.mutation;
    await act(api.members.start, { session, ageConfirmed: true });
    const chat = async () => (await t.query(api.chat.state, { session }))!;
    const work = async () => (await t.query(api.work.state, { session }))!;
    return {
      session,
      chat,
      work,
      ask: (text: string) => act(api.chat.ask, { session, text, piiConfirmed: false }),
      clockIn: () => act(api.work.clockIn, { session, page: "1" }),
      // 같은 답을 되풀이하면 막히므로, 내용이 상관없을 때는 매번 다르게 쓴다.
      answer: async (text = `답변 ${++n}`) =>
        act(api.work.answer, { session, assignmentId: (await work()).job!.id, content: { text } }),
      draw: async (strokes: Stroke[]) =>
        act(api.work.answer, {
          session,
          assignmentId: (await work()).job!.id,
          content: { strokes },
        }),
      skip: async (report: "욕설, 혐오" | null = null) =>
        act(api.work.skip, { session, assignmentId: (await work()).job!.id, report }),
      worry: async () =>
        act(api.work.worry, { session, assignmentId: (await work()).job!.id }),
      laugh: async () =>
        act(api.chat.laugh, { session, questionId: (await chat()).questions.at(-1)!.id }),
      report: async () =>
        act(api.chat.reportAnswer, {
          session,
          questionId: (await chat()).questions.at(-1)!.id,
          reason: "욕설, 혐오",
        }),
    };
  }
  async function worker() {
    const p = await person();
    await act(api.work.saveModel, { session: p.session, model: MODEL });
    await p.clockIn();
    return p;
  }
  // 예약 함수가 끝날 때까지 기다린다. 1ms는 convex-test 가짜 시계의 오차다.
  async function pass(ms: number) {
    await vi.advanceTimersByTimeAsync(ms + 1);
    await t.finishInProgressScheduledFunctions();
    // 방금 끝난 함수가 짝짓기를 예약했을 수 있다.
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
  }
  return { t, act, person, worker, pass };
}

describe("배정", () => {
  it("대기 중인 한 사람에게만 가고, 답하면 크레딧이 오간다", async () => {
    const { person, worker } = setup();
    const [asker, a, b] = [await person(), await worker(), await worker()];
    await asker.ask("점심 뭐 먹지?");
    expect((await a.work()).job?.text).toBe("점심 뭐 먹지?");
    expect((await b.work()).job).toBeNull();
    expect((await asker.chat()).questions[0]).toMatchObject({ status: "assigned", answer: null });

    expect(await a.answer(" 김치찌개 ")).toBe("ok");
    expect(await a.work()).toMatchObject({ credits: 4, phase: "available", job: null });
    expect(await asker.chat()).toMatchObject({
      credits: 2,
      questions: [{ status: "answered", answer: { text: "김치찌개", model: MODEL } }],
    });
  });

  it("오래 기다린 사람부터 받는다", async () => {
    const { person, worker } = setup();
    const [asker, a, b] = [await person(), await worker(), await worker()];
    await asker.ask("하나");
    await asker.ask("둘");
    expect((await a.work()).job?.text).toBe("하나");
    expect((await b.work()).job?.text).toBe("둘");
  });

  it("답변자가 없으면 기다렸다가 오래된 질문부터 간다", async () => {
    const { person, worker } = setup();
    const asker = await person();
    await asker.ask("하나");
    await asker.ask("둘");
    const a = await worker();
    expect((await a.work()).job?.text).toBe("하나");
    await a.answer();
    expect((await a.work()).job?.text).toBe("둘");
  });

  it("자기 질문은 자기에게 오지 않는다", async () => {
    const { worker } = setup();
    const a = await worker();
    await a.ask("내 질문");
    expect((await a.work()).job).toBeNull();
    const b = await worker();
    expect((await b.work()).job?.text).toBe("내 질문");
  });

  it("여럿이 한꺼번에 기다려도 한 번에 짝을 짓는다", async () => {
    const { t, person, worker } = setup();
    const askers = [await person(), await person()];
    for (const p of askers) for (const text of ["하나", "둘", "셋"]) await p.ask(text);
    const workers = [await worker(), await worker(), await worker(), await worker()];
    const jobs = await Promise.all(workers.map(async (w) => (await w.work()).job?.id));
    expect(new Set(jobs).size).toBe(4);
    expect(jobs).not.toContain(undefined);
    const rows = await t.run((ctx) => ctx.db.query("assignments").take(20));
    expect(rows).toHaveLength(4);
  });

  it("모델이 없으면 일할 수 없다", async () => {
    const { person } = setup();
    await expect((await person()).clockIn()).rejects.toThrow();
  });
});

describe("재배정", () => {
  it("60초가 지나면 다음 사람에게 가고, 놓친 사람은 쉰다", async () => {
    const { person, worker, pass } = setup();
    const [asker, a, b] = [await person(), await worker(), await worker()];
    await asker.ask("질문");
    await pass(ANSWER_LIMIT_MS);
    expect(await a.work()).toMatchObject({ phase: "paused", notice: "timeout", job: null });
    expect((await b.work()).job?.text).toBe("질문");
    // 다시 일해도 놓친 질문은 오지 않는다.
    await b.skip();
    await a.clockIn();
    expect(await a.work()).toMatchObject({ phase: "available", job: null });
  });

  it("늦게 온 답과 남의 배정에 대한 답은 받지 않는다", async () => {
    const { act, person, worker, pass } = setup();
    const [asker, a, b] = [await person(), await worker(), await worker()];
    await asker.ask("질문");
    const { id } = (await a.work()).job!;
    const send = (session: string) =>
      act(api.work.answer, { session, assignmentId: id, content: { text: "답" } });
    expect(await send(b.session)).toBe("late");
    await pass(ANSWER_LIMIT_MS);
    expect(await send(a.session)).toBe("late");
    expect((await a.work()).credits).toBe(3);
    expect((await asker.chat()).questions[0].answer).toBeNull();
  });

  it("그만두면 바로, 창을 닫으면 5초 뒤에 넘어간다", async () => {
    const { act, person, worker, pass } = setup();
    const [asker, a, b, c] = [await person(), await worker(), await worker(), await worker()];
    await asker.ask("질문");
    await act(api.work.clockOut, { session: a.session });
    expect((await a.work()).phase).toBe("off");
    expect((await b.work()).job?.text).toBe("질문");
    await act(api.work.leaving, { session: b.session, page: "1" });
    expect((await b.work()).job).not.toBeNull();
    await pass(LEAVE_GRACE_MS);
    expect((await b.work()).phase).toBe("off");
    expect((await c.work()).job?.text).toBe("질문");
  });

  it("새로고침이면 질문을 잃지 않는다", async () => {
    const { act, person, worker, pass } = setup();
    const [asker, a] = [await person(), await worker()];
    await asker.ask("질문");
    await act(api.work.leaving, { session: a.session, page: "1" });
    vi.advanceTimersByTime(1000);
    await act(api.work.signal, { session: a.session, page: "1" });
    await pass(LEAVE_GRACE_MS);
    expect((await a.work()).job?.text).toBe("질문");
  });

  it("닫힌 화면의 신호가 늦게 와도 새 화면을 끊지 않는다", async () => {
    const { act, worker, pass } = setup();
    const a = await worker();
    await act(api.work.signal, { session: a.session, page: "2" });
    await act(api.work.leaving, { session: a.session, page: "1" });
    await pass(LEAVE_GRACE_MS);
    expect((await a.work()).phase).toBe("available");
  });

  it("신호가 끊긴 사람은 건너뛴다", async () => {
    const { t, person, worker, pass } = setup();
    const [asker, a] = [await person(), await worker()];
    await pass(SILENT_AFTER_MS);
    const b = await worker();
    await asker.ask("질문");
    expect(await a.work()).toMatchObject({ phase: "paused", notice: "silent" });
    expect((await b.work()).job?.text).toBe("질문");
    expect(await t.mutation(api.work.signal, { session: a.session, page: "1" })).toBe(Date.now());
  });

  it("넘기면 다음 사람에게 가고 자기는 새 질문을 받는다", async () => {
    const { person, worker } = setup();
    const [asker, a, b] = [await person(), await worker(), await worker()];
    await asker.ask("하나");
    await a.skip();
    expect(await a.work()).toMatchObject({ phase: "available", credits: 3 });
    expect((await b.work()).job?.text).toBe("하나");
    await asker.ask("둘");
    expect((await a.work()).job?.text).toBe("둘");
  });

  it("질문자가 취소하면 답변자에게 알리고 환불은 한 번이다", async () => {
    const { act, person, worker, pass } = setup();
    const [asker, a] = [await person(), await worker()];
    await asker.ask("질문");
    const { id } = (await asker.chat()).questions[0];
    await act(api.chat.cancel, { session: asker.session, questionId: id });
    expect(await a.work()).toMatchObject({ phase: "available", notice: "cancelled", job: null });
    await pass(ANSWER_WAIT_MS);
    expect((await asker.chat()).credits).toBe(3);
  });
});

describe("10분 만료", () => {
  it("만료 직전에 받은 사람은 60초를 다 쓰고, 못 쓰면 그때 환불한다", async () => {
    const { t, person, worker, pass } = setup();
    const asker = await person();
    await asker.ask("하나");
    await asker.ask("둘");
    await pass(ANSWER_WAIT_MS - 10_000);
    const [a, b] = [await worker(), await worker()];
    await pass(10_000);
    expect((await asker.chat()).credits).toBe(1);
    expect(await a.answer()).toBe("ok");
    await pass(ANSWER_LIMIT_MS);
    expect(await b.work()).toMatchObject({ phase: "paused", notice: "timeout" });
    expect(await asker.chat()).toMatchObject({
      credits: 2,
      questions: [{ status: "answered" }, { status: "expired" }],
    });
    const rows = await t.run((ctx) => ctx.db.query("creditLedger").take(50));
    expect(rows.filter((r) => r.reason === "expired")).toHaveLength(1);
  });
});

describe("답변 검사", () => {
  it("막힌 답은 남지 않고 고쳐서 다시 보낼 수 있다", async () => {
    const { person, worker } = setup();
    const [asker, a] = [await person(), await worker()];
    await asker.ask("질문");
    expect(await a.answer("씨발")).toBe("banned");
    expect(await a.answer("자살해")).toBe("crisis");
    expect(await a.answer("010-1234-5678로 전화해")).toBe("contact");
    expect(await a.answer("카톡 아이디 box_99")).toBe("contact");
    expect((await asker.chat()).questions[0].answer).toBeNull();
    expect(await a.answer("괜찮은 답")).toBe("ok");
  });
});

describe("그림 답변", () => {
  const line: Stroke = { color: 2, size: 1, points: pack([10, 20, 500, 750, 1000, 0]) };

  it("획이 그대로 질문자에게만 간다", async () => {
    const { t, person, worker } = setup();
    const [asker, a, other] = [await person(), await worker(), await person()];
    await asker.ask("고양이 그려 줘");
    expect(await a.draw([line])).toBe("ok");
    expect((await a.work()).credits).toBe(4);
    const { id: questionId, answer } = (await asker.chat()).questions[0];
    expect(answer).toEqual({ text: null, model: MODEL, laughed: false });
    const see = (session: string) => t.query(api.chat.drawing, { session, questionId });
    const got = (await see(asker.session))!;
    expect(got).toMatchObject([{ color: 2, size: 1 }]);
    expect(unpack(got[0].points)).toEqual([10, 20, 500, 750, 1000, 0]);
    expect(await see(other.session)).toBeNull();
    expect(await see(a.session)).toBeNull();
    await asker.report();
    expect(await see(asker.session)).toBeNull();
  });

  it("이상한 그림은 받지 않고, 아무것도 저장하지 않는다", async () => {
    const { t, person, worker } = setup();
    const [asker, a] = [await person(), await worker()];
    await asker.ask("그려 줘");
    expect(await a.draw([])).toBe("empty");
    expect(await a.draw([{ ...line, color: 0 }])).toBe("empty");
    expect(await a.draw([{ ...line, color: 99 }])).toBe("broken");
    expect(await a.draw([{ ...line, size: 0.5 }])).toBe("broken");
    expect(await a.draw([{ ...line, points: pack([1, 2, 3]) }])).toBe("broken");
    expect(await a.draw([{ ...line, points: pack([]) }])).toBe("broken");
    expect(await a.draw([{ ...line, points: pack([10, 751]) }])).toBe("broken");
    expect(await a.draw(Array(301).fill(line))).toBe("too_big");
    expect(await a.draw([{ ...line, points: pack(Array(10_002).fill(1)) }])).toBe("too_big");
    expect(await t.run((ctx) => ctx.db.query("drawings").take(1))).toEqual([]);
    // 허용하는 가장 큰 그림은 받는다.
    const zigzag = Array.from({ length: 10_000 }, (_, i) => (i % 4 < 2 ? 1 : 300));
    expect(await a.draw([{ ...line, points: pack(zigzag) }])).toBe("ok");
  });

  it("점 하나나 똑같은 그림으로는 크레딧을 벌 수 없다", async () => {
    const { person, worker } = setup();
    const [asker, a] = [await person(), await worker()];
    await asker.ask("하나");
    await asker.ask("둘");
    const dot = { ...line, points: pack([500, 300]) };
    expect(await a.draw([dot])).toBe("too_simple");
    expect(await a.draw([dot, dot, dot])).toBe("too_simple");
    // 지우개로 길게 그은 것은 그린 것으로 치지 않는다.
    expect(await a.draw([dot, { ...line, color: 0 }])).toBe("too_simple");
    expect(await a.draw([line])).toBe("ok");
    expect(await a.draw([line])).toBe("repeat");
    expect((await a.work()).credits).toBe(4);
    expect(await a.draw([line, dot])).toBe("ok");
  });
});

describe("모델 저장", () => {
  it("규칙에 맞지 않으면 거절한다", async () => {
    const { act, person } = setup();
    const { session, work } = await person();
    const save = (model: Model) => act(api.work.saveModel, { session, model });
    expect(await save({ ...MODEL, name: "가".repeat(13) })).toBe("name_too_long");
    expect(await save({ ...MODEL, name: "씨발봇" })).toBe("name_banned");
    const [x, y, z] = MODEL.strengths;
    expect(await save({ ...MODEL, strengths: [x, y] })).toBe("strengths");
    expect(await save({ ...MODEL, strengths: [x, x, y] })).toBe("strengths");
    expect(await save({ ...MODEL, strengths: [x, y, { ...z, stars: 5 }] })).toBe("strengths");
    expect((await work()).model).toBeNull();
    expect(await save({ ...MODEL, name: "  " })).toBeNull();
    expect((await work()).model?.name).toBeNull();
  });
});

describe("신고", () => {
  it("신고한 답은 숨기고 내용을 보내지 않는다", async () => {
    const { person, worker } = setup();
    const [asker, a] = [await person(), await worker()];
    await asker.ask("질문");
    await a.answer("이상한 답");
    await asker.report();
    expect(JSON.stringify(await asker.chat())).not.toContain("이상한 답");
    expect((await asker.chat()).questions[0].answer).toBe("reported");
  });

  it("3명이 신고하면 24시간, 5명이면 7일 막는다. 한 사람은 한 명으로 센다", async () => {
    const { person, worker, pass } = setup();
    const a = await worker();
    const askers = await Promise.all([person(), person(), person(), person(), person()]);
    for (const p of [...askers, askers[0]]) await p.ask("질문");
    for (let i = 0; i < 6; i++) await a.answer();
    await askers[0].report();
    await askers[0].report();
    await askers[1].report();
    expect((await a.work()).blockedUntil).toBeNull();
    await askers[2].report();
    const until = (await a.work()).blockedUntil!;
    // 가짜 시계가 몇 ms 어긋나서 초 단위로 본다.
    expect(Math.round((until - Date.now()) / 1000)).toBe(DAY / 1000);
    expect((await a.work()).phase).toBe("off");
    await expect(a.clockIn()).rejects.toThrow();
    await askers[3].report();
    expect((await a.work()).blockedUntil).toBe(until);
    await askers[4].report();
    expect(Math.round(((await a.work()).blockedUntil! - Date.now()) / 1000)).toBe((7 * DAY) / 1000);
    await pass(7 * DAY);
    await a.clockIn();
    expect((await a.work()).phase).toBe("available");
  });

  it("같은 네트워크에서 여러 계정으로 신고해도 한 명으로 센다", async () => {
    const { t, person, worker } = setup();
    const a = await worker();
    const fakes = [await person("198.51.100.7"), await person("198.51.100.7"), await person("198.51.100.7")];
    // IPv6는 뒤쪽 주소를 바꿔도 같은 곳이다.
    const v6 = [await person("2001:db8:1:2::1"), await person("2001:db8:1:2:9:9:9:9")];
    for (const p of [...fakes, ...v6]) {
      await p.ask("질문");
      await a.answer();
      await p.report();
    }
    expect((await a.work()).blockedUntil).toBeNull();
    // 주소는 저장하지 않는다.
    const saved = JSON.stringify(await t.run((ctx) => ctx.db.query("reports").take(9)));
    expect(saved).not.toMatch(/198\.51|2001:db8/);
  });

  it("이의를 내면 운영자가 보고 풀어 준다. 푼 뒤에는 지난 신고를 세지 않는다", async () => {
    const { t, person, worker } = setup();
    const a = await worker();
    const askers = [await person(), await person(), await person(), await person()];
    for (const p of askers) {
      await p.ask("질문");
      await a.answer();
    }
    for (const p of askers.slice(0, 3)) await p.report();
    expect(await a.work()).toMatchObject({ phase: "off", appealed: false });
    expect(await t.query(internal.admin.appeals, {})).toEqual([]);

    await t.mutation(api.work.appeal, { session: a.session });
    expect((await a.work()).appealed).toBe(true);
    const [waiting] = await t.query(internal.admin.appeals, {});
    expect(waiting).toMatchObject({ name: "상자1호", reports: [{ answer: expect.stringContaining("답변") }, {}, {}] });

    await t.mutation(internal.admin.resolveAppeal, { memberId: waiting.memberId, accept: true });
    expect(await a.work()).toMatchObject({ blockedUntil: null, appealed: false });
    await askers[3].report();
    expect((await a.work()).blockedUntil).toBeNull();
  });

  it("막히지 않은 사람은 이의를 낼 수 없다", async () => {
    const { t, worker } = setup();
    const a = await worker();
    await t.mutation(api.work.appeal, { session: a.session });
    expect((await a.work()).appealed).toBe(false);
  });

  it("질문을 신고하면 넘어가고 질문자가 신고된다", async () => {
    const { t, person, worker } = setup();
    const [asker, a] = [await person(), await worker()];
    await asker.ask("이상한 질문");
    await a.skip("욕설, 혐오");
    expect((await a.work()).job).toBeNull();
    const rows = await t.run((ctx) => ctx.db.query("reports").take(5));
    expect(rows).toMatchObject([{ kind: "question", reason: "욕설, 혐오" }]);
  });
});

describe("위험해 보여요", () => {
  it("질문을 닫고 환불하고, 다른 사람에게 넘기지 않는다. 신고로 남지 않는다", async () => {
    const { t, person, worker } = setup();
    const [asker, a, b] = [await person(), await worker(), await worker()];
    await asker.ask("필터가 놓친 말");
    await a.worry();
    expect(await asker.chat()).toMatchObject({
      credits: 3,
      questions: [{ status: "worried", answer: null }],
    });
    expect(await a.work()).toMatchObject({ phase: "available", job: null, credits: 3 });
    expect((await b.work()).job).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("reports").take(5))).toEqual([]);
  });

  it("계속 누르면 질문을 닫지 않고 다음 사람에게 넘긴다", async () => {
    const { person, worker } = setup();
    const troll = await worker();
    const askers = [];
    for (let i = 0; i < 6; i++) askers.push(await person());
    for (const p of askers) {
      await p.ask("멀쩡한 질문");
      await troll.worry();
    }
    const statuses = await Promise.all(askers.map(async (p) => (await p.chat()).questions[0].status));
    expect(statuses).toEqual([...Array(5).fill("worried"), "waiting"]);
    const next = await worker();
    expect((await next.work()).job?.text).toBe("멀쩡한 질문");
  });

  it("남이 맡은 질문에는 누를 수 없다", async () => {
    const { t, person, worker } = setup();
    const [asker, a, b] = [await person(), await worker(), await worker()];
    await asker.ask("질문");
    const assignmentId = (await a.work()).job!.id;
    await t.mutation(api.work.worry, { session: b.session, assignmentId });
    expect((await asker.chat()).questions[0].status).toBe("assigned");
  });
});

describe("도배 막기", () => {
  const start = (t: ReturnType<typeof setup>["t"], ip: string, i: number) =>
    t
      .withRequestMetadata({ ip })
      .mutation(api.members.start, { session: `f${i}`.padStart(64, "0"), ageConfirmed: true });

  // 제한을 셋으로 나눠 세서, 막히는 때가 조금 이를 수 있다.
  it("한 네트워크에서 30명쯤 바로 들어오고, 그다음은 기다린다. 다른 곳은 상관없다", async () => {
    const { t, pass } = setup();
    const joined = [];
    for (let i = 0; i < 60; i++) joined.push(await start(t, "198.51.100.7", i));
    const count = joined.filter((r) => r === "ok").length;
    expect(count).toBeGreaterThanOrEqual(20);
    expect(count).toBeLessThanOrEqual(30);
    expect(await start(t, "198.51.100.8", 31)).toBe("ok");
    // 이미 들어온 사람은 막지 않는다.
    expect(await start(t, "198.51.100.7", 0)).toBe("ok");
    await pass(10 * 60 * 1000);
    expect(await start(t, "198.51.100.7", 99)).toBe("ok");
  });

  it("한 사람이 연달아 3개까지 묻고, 막히면 크레딧을 쓰지 않는다", async () => {
    const { t, person, pass } = setup();
    const asker = await person();
    for (let i = 0; i < 3; i++) {
      await asker.ask("질문");
      const questionId = (await asker.chat()).questions.at(-1)!.id;
      await t.mutation(api.chat.cancel, { session: asker.session, questionId });
    }
    expect(await asker.ask("또")).toEqual({ ok: false, reason: "too_fast" });
    expect((await asker.chat()).credits).toBe(3);
    await pass(10 * 1000);
    expect(await asker.ask("또")).toMatchObject({ ok: true });
  });

  it("한 네트워크에서 1분에 30개쯤 묻는다", async () => {
    const { person } = setup();
    const people = [];
    for (let i = 0; i < 20; i++) people.push(await person("198.51.100.7"));
    const results = [];
    for (const p of people) for (let i = 0; i < 3; i++) results.push(await p.ask("도배"));
    const count = results.filter((r) => r.ok).length;
    expect(count).toBeGreaterThanOrEqual(20);
    expect(count).toBeLessThanOrEqual(30);
    expect(results.at(-1)).toEqual({ ok: false, reason: "too_fast" });
    expect(await (await person()).ask("진짜 질문")).toMatchObject({ ok: true });
  });
});

it("30일이 지나면 답변, 배정, 신고도 지운다", async () => {
  const { t, act, person, worker, pass } = setup();
  const [asker, a] = [await person(), await worker()];
  await asker.ask("질문");
  await a.draw([{ color: 1, size: 0, points: pack([1, 1]) }]);
  await asker.report();
  await pass(31 * DAY);
  await act(internal.maintenance.purgeOldQuestions, {});
  await t.run(async (ctx) => {
    for (const table of ["questions", "answers", "drawings", "assignments", "reports"] as const) {
      expect(await ctx.db.query(table).take(1)).toEqual([]);
    }
  });
});

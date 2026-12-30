// @vitest-environment edge-runtime
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { pack } from "../lib/drawing";
import { ANSWER_LIMIT_MS } from "../lib/rules";
import { DAY, setup } from "./people";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const LINE = { color: 2, size: 1, points: pack([10, 20, 500, 750, 1000, 0]) };

it("만나자는 질문은 보내지 않고 크레딧도 쓰지 않는다", async () => {
  const { person } = setup();
  const asker = await person();
  expect(await asker.ask("우리 만나요")).toEqual({ ok: false, reason: "contact" });
  expect(await asker.chat()).toMatchObject({ credits: 3, questions: [] });
});

describe("봇 확인", () => {
  const SESSION = "e".repeat(64);
  const start = (t: ReturnType<typeof setup>["t"], proof?: string) =>
    t.action(api.members.start, { session: SESSION, ageConfirmed: true, proof });
  const cloudflare = (reply: () => Promise<Response>) => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    const fetch = vi.fn(reply);
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  const says = (body: object) => cloudflare(async () => Response.json(body));

  it("키가 없으면 묻지 않는다", async () => {
    expect(await start(setup().t)).toBe("ok");
  });

  it("사람이면 들어오고, 아니거나 값이 없으면 막는다", async () => {
    const { t } = setup();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const denied = says({ success: false, "error-codes": ["invalid-input-response"] });
    expect(await start(t)).toBe("bot");
    expect(await start(t, "x".repeat(2049))).toBe("bot");
    expect(denied).not.toHaveBeenCalled();
    expect(await start(t, "가짜")).toBe("bot");
    expect(await t.query(api.members.me, { session: SESSION })).toBeNull();
    says({ success: true });
    expect(await start(t, "진짜")).toBe("ok");
    expect(await t.query(api.members.me, { session: SESSION })).toMatchObject({ credits: 3 });
  });

  it("Cloudflare에 닿지 못하면 들여보낸다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    cloudflare(async () => {
      throw new Error("끊김");
    });
    expect(await start(setup().t, "진짜")).toBe("ok");
  });
});

describe("한 주소를 여럿이 쓸 때", () => {
  const IP = "198.51.100.7";
  const crowd = async (t: ReturnType<typeof setup>["t"], count: number) => {
    const from = t.withRequestMetadata({ ip: IP });
    const results = [];
    for (let i = 0; i < count; i++) {
      const session = i.toString(16).padStart(64, "0");
      results.push(
        await from.action(api.members.start, { session, ageConfirmed: true, proof: "값" }),
      );
    }
    return results.filter((r) => r === "ok").length;
  };
  const cloudflare = (reply: () => Promise<Response>) => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubGlobal("fetch", vi.fn(reply));
  };

  it("봇 확인을 통과하면 한꺼번에 200명이 들어오고, 끝없이 받지는 않는다", async () => {
    cloudflare(async () => Response.json({ success: true }));
    expect(await crowd(setup().t, 200)).toBe(200);
    const all = await crowd(setup().t, 400);
    expect(all).toBeGreaterThanOrEqual(250);
    expect(all).toBeLessThanOrEqual(300);
  });

  it("Cloudflare가 답하지 않는 동안은 봇 확인을 켜기 전처럼 센다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    cloudflare(async () => {
      throw new Error("끊김");
    });
    expect(await crowd(setup().t, 60)).toBeLessThanOrEqual(30);
  });

  it("봇 확인을 켜면 1분에 30개 넘게 물을 수 있다", async () => {
    cloudflare(async () => Response.json({ success: true }));
    const { person } = setup();
    const results = [];
    for (let i = 0; i < 60; i++) results.push(await (await person(IP, "값")).ask("질문"));
    expect(results.every((r) => r.ok)).toBe(true);
  });
});

describe("그림 끄기", () => {
  it("끄면 그림을 받지 않고 글은 받는다. 다시 켤 수 있다", async () => {
    const { t, person, worker } = setup();
    const [asker, a] = [await person(), await worker()];
    expect((await a.work()).drawing).toBe(true);
    await t.mutation(internal.admin.setDrawing, { on: false });
    expect((await a.work()).drawing).toBe(false);
    await asker.ask("그려 줘");
    expect(await a.draw([LINE])).toBe("drawing_off");
    expect(await a.answer()).toBe("ok");
    await t.mutation(internal.admin.setDrawing, { on: true });
    await asker.ask("또 그려 줘");
    expect(await a.draw([LINE])).toBe("ok");
  });
});

describe("내 기록 모두 지우기", () => {
  it("내 질문과 받은 답, 크레딧 기록이 사라지고 다시 처음부터 시작한다", async () => {
    const { t, person, worker, pass } = setup();
    const [me, a] = [await person(), await worker()];
    await me.ask("지울 질문");
    await a.draw([LINE]);
    await t.mutation(api.members.erase, { session: me.session });
    await pass(0);
    expect(await t.query(api.chat.state, { session: me.session })).toBeNull();
    await expect(me.ask("또")).rejects.toThrow();
    await t.run(async (ctx) => {
      for (const table of ["questions", "answers", "drawings", "assignments"] as const) {
        expect(await ctx.db.query(table).collect(), table).toEqual([]);
      }
      // 남은 것은 답한 사람의 것뿐이다.
      expect(await ctx.db.query("members").collect()).toHaveLength(1);
      expect(await ctx.db.query("sessions").collect()).toHaveLength(1);
      expect(await ctx.db.query("creditLedger").collect()).toHaveLength(2);
    });
    await t.action(api.members.start, { session: me.session, ageConfirmed: true });
    expect(await me.chat()).toEqual({ credits: 3, questions: [] });
  });

  it("답을 기다리던 질문은 닫고, 쓰던 사람에게 취소라고 알린다", async () => {
    const { t, person, worker, pass } = setup();
    const [me, a] = [await person(), await worker()];
    await me.ask("하나");
    await me.ask("둘");
    await a.signal();
    await t.mutation(api.members.erase, { session: me.session });
    await pass(0);
    expect(await a.work()).toMatchObject({ phase: "available", notice: "cancelled", job: null });
    await pass(20 * 60 * 1000); // 예약해 둔 만료가 오류 없이 지나간다.
    expect(await t.run((ctx) => ctx.db.query("questions").collect())).toEqual([]);
  });

  it("맡은 질문은 넘기고, 남에게 준 답은 이름을 떼고 남긴다. 랭킹에서도 빠진다", async () => {
    const { t, person, worker, pass } = setup();
    const [asker, me, b] = [await person(), await worker(), await worker()];
    await asker.ask("하나");
    await me.answer("남는 답");
    await asker.laugh();
    await asker.ask("둘");
    await t.mutation(api.members.erase, { session: me.session });
    await pass(0);
    const { questions } = await asker.chat();
    expect(questions[0].answer).toEqual({
      text: "남는 답",
      model: { name: null, strengths: [] },
      laughed: true,
    });
    expect((await b.work()).job?.text).toBe("둘");
    expect(await t.run((ctx) => ctx.db.query("scores").collect())).toEqual([]);
  });

  it("신고된 질문과 답은 30일까지 남긴다", async () => {
    const { t, person, worker, pass } = setup();
    const [asker, a] = [await person(), await worker()];
    await asker.ask("나쁜 답을 받은 질문");
    await a.answer("나쁜 답");
    await asker.report();
    await asker.ask("신고당할 질문");
    await a.skip("욕설, 혐오");
    for (const { session } of [asker, a]) await t.mutation(api.members.erase, { session });
    await pass(0);
    const reports = await t.query(internal.admin.reports, {});
    expect(reports.map((r) => r.talk?.question)).toEqual(["신고당할 질문", "나쁜 답을 받은 질문"]);
    expect(reports[1]).toMatchObject({ kind: "answer", talk: { answer: "나쁜 답" } });
    await pass(31 * DAY);
    await t.mutation(internal.maintenance.purgeOldQuestions, {});
    expect(await t.query(internal.admin.reports, {})).toEqual([]);
  });

  it("신고된 질문이 답을 기다리는 중이었으면 더 돌리지 않는다", async () => {
    const { t, person, worker, pass } = setup();
    const [asker, a, b] = [await person(), await worker(), await worker()];
    await asker.ask("신고당할 질문");
    await a.skip("욕설, 혐오");
    await b.signal();
    expect((await b.work()).job?.text).toBe("신고당할 질문");
    await t.mutation(api.members.erase, { session: asker.session });
    await pass(0);
    expect(await b.work()).toMatchObject({ phase: "available", notice: "cancelled", job: null });
    expect(await t.query(internal.admin.reports, {})).toHaveLength(1);
  });

  it("질문이 많아도 끝까지 지우고, 남의 것은 건드리지 않는다", async () => {
    const { t, person } = setup();
    const [me, other] = [await person(), await person()];
    await other.ask("남의 질문");
    await t.run(async (ctx) => {
      const [{ _id: askerId }] = await ctx.db.query("members").collect();
      for (let i = 0; i < 250; i++) {
        await ctx.db.insert("questions", { askerId, text: `${i}`, status: "expired" });
      }
    });
    await t.mutation(api.members.erase, { session: me.session });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await t.run((ctx) => ctx.db.query("questions").collect());
    expect(left.map((q) => q.text)).toEqual(["남의 질문"]);
  });
});

describe("오래된 기록 지우기", () => {
  it("1년 동안 쓰지 않은 회원만 지운다", async () => {
    const { t, person, pass } = setup();
    const [idle, active] = [await person(), await person()];
    await pass(200 * DAY);
    await active.ask("질문");
    await pass(200 * DAY);
    await t.mutation(internal.maintenance.purgeIdleMembers, {});
    await pass(0);
    expect(await t.query(api.members.me, { session: idle.session })).toBeNull();
    expect(await t.query(api.members.me, { session: active.session })).not.toBeNull();
  });

  it("30일이 지난 크레딧 기록은 지워도 잔액은 그대로다", async () => {
    const { t, person, pass } = setup();
    const me = await person();
    await me.ask("질문");
    await pass(31 * DAY);
    await t.mutation(internal.maintenance.purgeOldRecords, {});
    await t.mutation(internal.maintenance.purgeRateLimits, {});
    expect(await t.run((ctx) => ctx.db.query("creditLedger").collect())).toEqual([]);
    expect((await me.chat()).credits).toBe(3); // 답이 없어서 돌려받았다.
  });
});

describe("운영자", () => {
  it("글로 찾아서 지운다. 답을 쓰는 중이어도 지울 수 있다", async () => {
    const { t, person, worker, pass } = setup();
    const [asker, a] = [await person(), await worker()];
    await asker.ask("답에 이름이 나온다");
    await a.answer("홍길동이 그랬다");
    await asker.ask("홍길동이 누구야");
    await a.signal();
    const found = await t.query(internal.admin.find, { text: "홍길동" });
    expect(found.map((f) => f.question).sort()).toEqual(["답에 이름이 나온다", "홍길동이 누구야"]);
    for (const { questionId } of found) await t.mutation(internal.admin.remove, { questionId });
    expect((await asker.chat()).questions).toEqual([]);
    expect(await a.work()).toMatchObject({ job: null, notice: "cancelled" });
    await pass(ANSWER_LIMIT_MS);
    expect(await t.query(internal.admin.find, { text: " " })).toEqual([]);
  });

  it("신고가 쌓이기 전에 바로 막을 수 있다", async () => {
    const { t, person, worker } = setup();
    const [asker, a] = [await person(), await worker()];
    await asker.ask("질문");
    await a.answer("아주 나쁜 답");
    await asker.report();
    const [{ targetId }] = await t.query(internal.admin.reports, { count: 1 });
    await t.mutation(internal.admin.blockMember, { memberId: targetId, days: 7 });
    expect((await a.work()).phase).toBe("off");
    await expect(a.clockIn()).rejects.toThrow();
  });
});

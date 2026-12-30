import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import type { Stroke } from "../lib/drawing";
import type { Model } from "../lib/model";

const modules = import.meta.glob("../convex/**/*.ts");
export const DAY = 24 * 60 * 60 * 1000;
export const MODEL: Model = {
  name: "상자1호",
  strengths: [
    { name: "공감", stars: 5 },
    { name: "드립", stars: 4 },
    { name: "논리", stars: 3 },
  ],
};

/** 여러 사람이 드나드는 서버. 가짜 시계를 켜고 쓴다. */
export function setup() {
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
  async function person(ip?: string, proof?: string) {
    const session = (++n).toString(16).padStart(64, "0");
    const from = t.withRequestMetadata({ ip: ip ?? `203.0.113.${n}` });
    const act = (async (...args: Parameters<typeof t.mutation>) => {
      const result = await (from.mutation as (...a: unknown[]) => Promise<unknown>)(...args);
      await pass(0);
      return result;
    }) as unknown as typeof t.mutation;
    await from.action(api.members.start, { session, ageConfirmed: true, proof });
    const chat = async () => (await t.query(api.chat.state, { session }))!;
    const work = async () => (await t.query(api.work.state, { session }))!;
    return {
      session,
      chat,
      work,
      ask: (text: string) => act(api.chat.ask, { session, text, piiConfirmed: false }),
      clockIn: () => act(api.work.clockIn, { session, page: "1" }),
      clockOut: () => act(api.work.clockOut, { session }),
      /** 화면이 켜져 있다는 신호. 실제 화면은 질문을 받자마자 보낸다. */
      signal: () => act(api.work.signal, { session, page: "1" }),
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
  async function worker(ip?: string) {
    const p = await person(ip);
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

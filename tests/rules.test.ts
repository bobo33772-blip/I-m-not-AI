import { describe, expect, it } from "vitest";
import { ANSWER_WAIT_MS, ask, cancel, expire, initialState, type ChatState } from "../lib/rules";

const q = (state: ChatState, text: string, id = text, piiConfirmed = false) =>
  ask(state, { id, text, now: 0, piiConfirmed });

describe("크레딧", () => {
  it("질문 3개를 쓰면 네 번째는 막힌다", () => {
    let s = initialState;
    for (const t of ["하나", "둘", "셋"]) {
      const [next, r] = q(s, t);
      expect(r.ok).toBe(true);
      s = next;
    }
    expect(s.credits).toBe(0);
    expect(q(s, "넷")).toEqual([s, { ok: false, reason: "no_credit" }]);
  });

  it("막힌 질문은 크레딧을 쓰지 않고 남지 않는다", () => {
    for (const t of ["죽고 싶어", "씨발", "  ", "가".repeat(301), "010-1234-5678"]) {
      const [s, r] = q(initialState, t);
      expect(r.ok).toBe(false);
      expect(s).toBe(initialState);
    }
  });

  it("크레딧이 없어도 상담 안내가 먼저다", () => {
    expect(q({ ...initialState, credits: 0 }, "죽고 싶어 씨발")[1]).toEqual({ ok: false, reason: "crisis" });
  });

  it("개인정보는 확인하면 보낸다", () => {
    expect(q(initialState, "010-1234-5678", "a", true)[1].ok).toBe(true);
  });

  it("취소하면 한 번만 돌려준다", () => {
    const [s] = q(initialState, "하나", "a");
    const once = cancel(s, "a");
    expect(once.credits).toBe(3);
    expect(cancel(once, "a").credits).toBe(3);
  });

  it("10분이 지난 질문만 돌려준다", () => {
    const [s] = q(initialState, "하나", "a");
    expect(expire(s, ANSWER_WAIT_MS - 1)).toBe(s);
    const done = expire(s, ANSWER_WAIT_MS);
    expect(done.credits).toBe(3);
    expect(done.questions[0].status).toBe("expired");
    expect(expire(cancel(s, "a"), ANSWER_WAIT_MS).credits).toBe(3);
  });
});

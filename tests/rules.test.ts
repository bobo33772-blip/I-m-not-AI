import { describe, expect, it } from "vitest";
import { MAX_QUESTION_LENGTH, screenQuestion } from "../lib/rules";

const screen = (text: string, credits = 3, piiConfirmed = false) =>
  screenQuestion({ text, credits, piiConfirmed });

describe("질문 검사 순서", () => {
  it("보내도 되는 질문은 통과한다", () => expect(screen("점심 뭐 먹지?")).toBeNull());
  it("빈 질문과 긴 질문", () => {
    expect(screen("  ")).toEqual({ ok: false, reason: "empty" });
    expect(screen("가".repeat(MAX_QUESTION_LENGTH))).toBeNull();
    expect(screen("가".repeat(MAX_QUESTION_LENGTH + 1))).toEqual({ ok: false, reason: "too_long" });
  });
  it("크레딧이 없고 욕설이 섞여도 상담 안내가 먼저다", () =>
    expect(screen("죽고 싶어 씨발", 0)).toEqual({ ok: false, reason: "crisis" }));
  it("크레딧이 없으면 막는다", () =>
    expect(screen("안녕", 0)).toEqual({ ok: false, reason: "no_credit" }));
  it("개인정보는 확인하면 보낸다", () => {
    expect(screen("010-1234-5678")).toEqual({ ok: false, reason: "pii", kinds: ["전화번호"] });
    expect(screen("010-1234-5678", 3, true)).toBeNull();
  });
  it("주민등록번호와 카드번호는 확인해도 보내지 않는다", () => {
    for (const text of ["900101-1234567 운세 봐줘", "1234 5678 9012 3456 이 카드 돼?"]) {
      expect(screen(text, 3, true)).toEqual({ ok: false, reason: "secret_number" });
    }
  });
});

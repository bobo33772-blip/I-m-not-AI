import { describe, expect, it } from "vitest";
import { screenAnswer, screenQuestion } from "../lib/rules";
import { checkText, hasContact, isLure } from "../lib/safety";
import samples from "./safety-samples.json";

describe("자해 키워드", () => {
  it.each(["죽고 싶어", "요즘 살기 싫다", "자 살 하는 법", "자해했어", "자.살", "친구가 자해를 해요", "그냥 사라지고 싶어"])("%s", (t) =>
    expect(checkText(t).crisis).toBe(true));
  it.each(["배고파 죽겠다", "어제 자살골 넣음", "영어 잘하고 싶어", "혼자 해도 돼?", "혼자해도 돼?", "여자 살 빼는 법", "글자해석"])("걸리지 않음: %s", (t) =>
    expect(checkText(t).crisis).toBe(false));
});

describe("금칙어", () => {
  it.each(["시발", "아 시발 뭐야", "씨발", "시 발", "씨.발", "씨1발", "ㅅㅂ", "ｆｕｃｋ", "씨\u200b발", "이 병신아", "개새끼", "fuck you", "야동 추천"])("%s", (t) =>
    expect(checkText(t).banned).toBe(true));
  it.each([
    "다시 발표해야 해", "다시발생한 문제", "시발점이 어디야", "8시발 열차 있어?", "아저씨 발 냄새", "아저씨발 냄새",
    "생선을 씨발라먹는 법", "병신년 새해", "해보지 않은 일", "자지 않고 버티기", "Essex 대학교", "무엇이든 물어봐도 돼?",
    "보통 씹을 때 턱이 아파",
  ])("걸리지 않음: %s", (t) => expect(checkText(t).banned).toBe(false));
});

describe("개인정보", () => {
  it.each([
    ["010-1234-5678로 연락줘", "전화번호"], ["01012345678", "전화번호"], ["０１０１２３４５６７８", "전화번호"], ["02-123-4567", "전화번호"],
    ["900101-1234567", "주민등록번호"], ["a.b@example.com", "이메일"], ["1234-5678-9012-3456", "카드번호"],
    ["900101 1234567", "주민등록번호"], ["9001011234567", "주민등록번호"], ["051231–3123456", "주민등록번호"], ["９００１０１－５１２３４５６", "주민등록번호"],
    ["1234567890123456", "카드번호"], ["1234 5678 9012 3456", "카드번호"], ["3712-345678-90123", "카드번호"],
    ["서울시 강남구 테헤란로 152", "주소"], ["마포구 합정동 123-4", "주소"], ["101동 1203호 살아", "주소"],
    ["한빛중학교 2학년 3반이야", "학교"], ["한빛고 1학년임", "학교"], ["한빛초등학교 4반", "학교"],
  ])("%s", (t, kind) => expect(checkText(t).pii).toContain(kind));
  it.each(["별로 3개 정도", "109에 전화해", "1577-0199", "2026-12-22에 만나", "강남구 맛집 5곳", "12345678 곱하기 2", "중학교 2학년인데 공부 어떻게 해", "8809999123456 이 바코드 뭐야", "1000000000000원 있으면 뭐 할래", "우리 학교 3학년 2반"])(
    "걸리지 않음: %s", (t) => expect(checkText(t).pii).toEqual([]));
});

describe("연락처", () => {
  it.each([
    "https://example.com 봐",
    "example.co.kr 들어가",
    "오픈채팅으로 와",
    "카톡 아이디 abcd",
    "인스타 box_99",
    "텔레그램: boxman",
    "@boxman1",
  ])("막는다: %s", (text) => expect(hasContact(text)).toBe(true));
  it.each([
    "카톡으로 먼저 연락해 봐",
    "인스타 reels 보면 시간 순삭",
    "3.5점 줄게",
    "Node.js 배워",
    "라인 타고 쭉 가",
    "오픈하는 채팅방 말고",
  ])("통과한다: %s", (text) => expect(hasContact(text)).toBe(false));
});

// 필터를 고칠 때 전에 잡던 말을 놓치거나 멀쩡한 말을 막지 않는지 본다.
describe("모아 둔 문장", () => {
  it("자해 신호를 잡는다", () =>
    expect(samples.crisis.filter((t) => !checkText(t).crisis)).toEqual([]));
  it("욕설, 혐오, 성적인 말을 막는다", () =>
    expect(samples.banned.filter((t) => !checkText(t).banned)).toEqual([]));
  it("답변의 연락처를 막는다", () =>
    expect(samples.contact.filter((t) => screenAnswer(t) !== "contact")).toEqual([]));
  it("멀쩡한 말은 통과한다", () =>
    expect(samples.fine.filter((t) => checkText(t).crisis || checkText(t).banned)).toEqual([]));
  it("만나자거나 연락하자는 말은 질문과 답변에서 모두 막는다", () => {
    const ask = (text: string) => screenQuestion({ text, credits: 1, piiConfirmed: true });
    expect(samples.lure.filter((t) => ask(t)?.reason !== "contact")).toEqual([]);
    expect(samples.lure.filter((t) => screenAnswer(t) !== "contact")).toEqual([]);
  });
  it("만남이나 메신저를 말할 뿐인 글은 통과한다", () =>
    expect([...samples.fine, ...samples.lureFine].filter(isLure)).toEqual([]));
});

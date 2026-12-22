import { expect, it } from "vitest";
import { sameAnswer, screenAnswer } from "../lib/rules";
import { cleanCode, showCode } from "../lib/transfer";
import { weekOf, weekStart } from "../lib/week";

const kst = (text: string) => Date.parse(`${text}+09:00`);

it("한 주는 한국 시각 월요일 0시에 바뀐다", () => {
  const monday = weekOf(kst("2026-12-21T00:00:00")); // 월요일
  expect(weekOf(kst("2026-12-20T23:59:59"))).toBe(monday - 1);
  expect(weekOf(kst("2026-12-27T23:59:59"))).toBe(monday);
  expect(weekOf(kst("2026-12-28T00:00:00"))).toBe(monday + 1);
  expect(weekStart(monday)).toBe(kst("2026-12-21T00:00:00"));
});

it("이전 코드는 소문자와 줄표를 섞어 넣어도 된다", () => {
  expect(cleanCode(" abcd-2345 ")).toBe("ABCD2345");
  expect(showCode("ABCD2345")).toBe("ABCD-2345");
});

it.each([".", "ㅋ", "ㅋㅋㅋㅋ", "ㅇㅇ", "ㅠㅠ...", "네", "7", "? ? ?"])("성의 없는 답은 막는다: %s", (text) =>
  expect(screenAnswer(text)).toBe("too_short"));
it.each(["몰라", "42", "👍", "아뇨ㅋㅋ", "ok", "응 아니"])("짧아도 보낼 수 있다: %s", (text) =>
  expect(screenAnswer(text)).toBeNull());

it("문장 부호만 바꾼 답은 같은 답이다", () => {
  expect(sameAnswer("김치찌개 드세요", "김치찌개 드세요!! ㅋㅋ")).toBe(true);
  expect(sameAnswer("김치찌개 드세요", "된장찌개 드세요")).toBe(false);
  expect(sameAnswer("👍", "👎")).toBe(false);
});

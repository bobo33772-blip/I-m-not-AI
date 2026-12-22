import { expect, it } from "vitest";
import { screenModel, type Model } from "../lib/model";

const strengths: Model["strengths"] = [
  { name: "공감", stars: 4 },
  { name: "드립", stars: 4 },
  { name: "논리", stars: 4 },
];

it.each(["ChatGPT", "챗 G P T", "ＧＰＴ-5", "클.로.드", "제미나이", "Gemini2", "가짜 AI", "내 AI임다 공식", "운영자입니다", "경찰청"])(
  "실제 AI나 사칭 이름은 막는다: %s", (name) => expect(screenModel({ name, strengths })).toBe("name_taken"));

it.each(["야근하는상자", "라마목장", "시리얼러버", "공식먹는하마", "경상도사나이", "내가AI다", "시스템에어컨", "제타함수", "AI아님", null])(
  "쓸 수 있다: %s", (name) => expect(screenModel({ name, strengths })).toBeNull());

it("욕설과 연락처는 따로 알린다", () => {
  expect(screenModel({ name: "병신", strengths })).toBe("name_banned");
  expect(screenModel({ name: "@box_1", strengths })).toBe("name_banned");
});

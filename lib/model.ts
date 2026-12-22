import { checkText, hasContact } from "./safety";

/** 답변자가 정하는 모델 이름과 강점. 화면과 서버가 같이 쓴다. */

export const STRENGTHS = [
  "공감",
  "현실조언",
  "정보처리",
  "이미지",
  "드립",
  "창의력",
  "논리",
  "잡지식",
] as const;

export type StrengthName = (typeof STRENGTHS)[number];
export type Strength = { name: StrengthName; stars: number };
export type Model = { name: string | null; strengths: Strength[] };

export const MAX_MODEL_NAME = 12;
export const STRENGTH_COUNT = 3;
export const MAX_STARS = 5;
export const TOTAL_STARS = 12;
export const NAMELESS = "이름 없는 모델";

export type ModelRejection = "name_too_long" | "name_banned" | "strengths";

/** 쓸 수 없는 모델이면 이유를, 괜찮으면 null을 돌려준다. */
export function screenModel(model: Model): ModelRejection | null {
  const name = model.name?.trim() ?? "";
  if (name.length > MAX_MODEL_NAME) return "name_too_long";
  const safety = checkText(name);
  if (safety.banned || safety.crisis || safety.pii.length > 0 || hasContact(name)) {
    return "name_banned";
  }
  const { strengths } = model;
  const distinct = new Set(strengths.map((s) => s.name)).size;
  const starsOk = strengths.every(
    (s) => Number.isInteger(s.stars) && s.stars >= 1 && s.stars <= MAX_STARS,
  );
  const total = strengths.reduce((sum, s) => sum + s.stars, 0);
  if (
    strengths.length !== STRENGTH_COUNT ||
    distinct !== STRENGTH_COUNT ||
    !starsOk ||
    total !== TOTAL_STARS
  ) {
    return "strengths";
  }
  return null;
}

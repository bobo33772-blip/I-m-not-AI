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

export type ModelRejection = "name_too_long" | "name_banned" | "name_taken" | "strengths";

/** 실제 AI 이름, 비슷한 서비스 이름, 운영자나 기관을 사칭하는 이름. 띄어쓰기와 기호를 지우고 본다. */
const IMPERSONATION = [
  /gpt|지피티|쥐피티|openai|오픈에이아이|클로드|claude|anthropic|앤트로픽|앤스로픽|gemini|제미나이|제미니|재미나이/,
  /copilot|코파일럿|grok|그록|perplexity|퍼플렉시티|deepseek|딥시크|llama\d|qwen|midjourney|미드저니|dalle|달리3/,
  /wrtn|뤼튼|에이닷|클로바|clova|하이퍼클로바|빅스비|bixby|^(시리|siri)$|알렉사|alexa|카나나|제타ai/,
  /가짜ai|니세모노|ニセモノ|nisemono|aislop|내ai(임|입)다|naeaiimda/,
  /운영(자|진|팀)|관리자|개발자공식|공식(계정|모델|ai|봇)|고객센터|^(admin\w*|administrator|system|시스템|moderator|staff|official)$/,
  /경찰|검찰|금융감독원|금감원|국세청|국정원|보건복지부|청와대|대통령실|상담전화|자살예방/,
];

/** 쓸 수 없는 모델이면 이유를, 괜찮으면 null을 돌려준다. */
export function screenModel(model: Model): ModelRejection | null {
  const name = model.name?.trim() ?? "";
  if (name.length > MAX_MODEL_NAME) return "name_too_long";
  const safety = checkText(name);
  if (safety.banned || safety.crisis || safety.pii.length > 0 || hasContact(name)) {
    return "name_banned";
  }
  const plain = name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (IMPERSONATION.some((re) => re.test(plain))) return "name_taken";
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

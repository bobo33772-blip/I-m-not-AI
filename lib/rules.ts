import { checkText, type PiiKind } from "./safety";

/** 화면과 서버가 같이 쓰는 규칙. 크레딧을 실제로 바꾸는 일은 convex/에서만 한다. */

export const INITIAL_CREDITS = 3;
export const MAX_QUESTION_LENGTH = 300;
export const ANSWER_WAIT_MS = 10 * 60 * 1000;

export type Rejection =
  | { ok: false; reason: "empty" | "too_long" | "crisis" | "banned" | "no_credit" }
  | { ok: false; reason: "pii"; kinds: PiiKind[] };

/** 보낼 수 없는 질문이면 이유를, 보내도 되면 null을 돌려준다. */
export function screenQuestion(input: {
  text: string;
  credits: number;
  piiConfirmed: boolean;
}): Rejection | null {
  const text = input.text.trim();
  if (!text) return { ok: false, reason: "empty" };
  if (text.length > MAX_QUESTION_LENGTH) return { ok: false, reason: "too_long" };

  // 상담 안내가 먼저다. 크레딧이 없거나 욕설이 섞여도 번호는 보여야 한다.
  const safety = checkText(text);
  if (safety.crisis) return { ok: false, reason: "crisis" };
  if (safety.banned) return { ok: false, reason: "banned" };
  if (input.credits < 1) return { ok: false, reason: "no_credit" };
  if (safety.pii.length > 0 && !input.piiConfirmed) {
    return { ok: false, reason: "pii", kinds: safety.pii };
  }
  return null;
}

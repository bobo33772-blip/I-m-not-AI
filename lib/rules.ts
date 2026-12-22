import { checkText, type PiiKind } from "./safety";

/** 질문과 크레딧 규칙. 저장 방식과 상관없는 순수 함수만 둔다. */

export const INITIAL_CREDITS = 3;
export const MAX_QUESTION_LENGTH = 300;
export const ANSWER_WAIT_MS = 10 * 60 * 1000;

export type QuestionStatus = "waiting" | "cancelled" | "expired";

export type Question = {
  id: string;
  text: string;
  createdAt: number;
  status: QuestionStatus;
};

export type ChatState = {
  onboarded: boolean;
  credits: number;
  questions: Question[];
};

export type AskResult =
  | { ok: true }
  | { ok: false; reason: "empty" | "too_long" | "crisis" | "banned" | "no_credit" }
  | { ok: false; reason: "pii"; kinds: PiiKind[] };

export const initialState: ChatState = {
  onboarded: false,
  credits: INITIAL_CREDITS,
  questions: [],
};

export function ask(
  state: ChatState,
  input: { id: string; text: string; now: number; piiConfirmed: boolean },
): [ChatState, AskResult] {
  const text = input.text.trim();
  if (!text) return [state, { ok: false, reason: "empty" }];
  if (text.length > MAX_QUESTION_LENGTH) return [state, { ok: false, reason: "too_long" }];

  // 상담 안내가 먼저다. 크레딧이 없거나 욕설이 섞여도 번호는 보여야 한다.
  const safety = checkText(text);
  if (safety.crisis) return [state, { ok: false, reason: "crisis" }];
  if (safety.banned) return [state, { ok: false, reason: "banned" }];
  if (state.credits < 1) return [state, { ok: false, reason: "no_credit" }];
  if (safety.pii.length > 0 && !input.piiConfirmed) {
    return [state, { ok: false, reason: "pii", kinds: safety.pii }];
  }

  const question: Question = { id: input.id, text, createdAt: input.now, status: "waiting" };
  return [
    { ...state, credits: state.credits - 1, questions: [...state.questions, question] },
    { ok: true },
  ];
}

/** 기다리는 질문만 닫고 크레딧을 돌려준다. 이미 닫힌 질문은 두 번 환불하지 않는다. */
function close(state: ChatState, ids: Set<string>, status: "cancelled" | "expired"): ChatState {
  const targets = state.questions.filter((q) => ids.has(q.id) && q.status === "waiting");
  if (targets.length === 0) return state;
  return {
    ...state,
    credits: state.credits + targets.length,
    questions: state.questions.map((q) => (targets.includes(q) ? { ...q, status } : q)),
  };
}

export function cancel(state: ChatState, id: string): ChatState {
  return close(state, new Set([id]), "cancelled");
}

export function expire(state: ChatState, now: number): ChatState {
  const due = state.questions.filter((q) => now - q.createdAt >= ANSWER_WAIT_MS);
  return close(state, new Set(due.map((q) => q.id)), "expired");
}

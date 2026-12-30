import { checkText, hasContact, isLure, visible, type PiiKind } from "./safety";

/** 화면과 서버가 같이 쓰는 규칙. 크레딧을 실제로 바꾸는 일은 convex/에서만 한다. */

export const INITIAL_CREDITS = 3;
export const MAX_QUESTION_LENGTH = 300;
export const ANSWER_WAIT_MS = 10 * 60 * 1000;

export const MAX_ANSWER_LENGTH = 500;
export const ANSWER_LIMIT_MS = 60 * 1000;
/** 답변자 화면이 켜져 있다고 알리는 간격. 짧을수록 서버 호출이 늘어 요금이 든다. */
export const SIGNAL_EVERY_MS = 2 * 60 * 1000;
/** 이만큼 신호가 없으면 자리를 비운 것으로 본다. 뒤로 가려진 탭은 신호가 1분까지 늦어진다. */
export const SILENT_AFTER_MS = 5 * 60 * 1000;
/** 질문을 받은 화면은 바로 받았다고 알린다. 이 안에 없으면 꺼진 화면으로 보고 다음 사람에게 넘긴다. */
export const SEEN_WITHIN_MS = 10 * 1000;
/** 화면을 닫았다는 신호가 온 뒤 기다리는 시간. 새로고침이면 그 사이에 다시 신호가 온다. */
export const LEAVE_GRACE_MS = 5 * 1000;
/** 답하지 않은 질문이 이만큼 이어지면 쉬게 한다. 답하지 않고 남의 질문만 모으는 사람을 막는다. */
export const MAX_PASSES = 5;
export const REST_MS = 10 * 60 * 1000;

export const REPORT_REASONS = [
  "욕설, 혐오",
  "성적인 내용",
  "만남이나 신상 요구",
  "개인정보, 연락처",
  "위험하거나 해로운 말",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * 확인해도 보내지 않는 번호가 있는지. 주민등록번호는 본인이 동의해도 받아서 저장할 수 없다
 * (개인정보 보호법 제24조의2). 카드번호는 모르는 사람에게 가면 돈을 잃는다.
 */
export const hasSecretNumber = (kinds: PiiKind[]) =>
  kinds.some((kind) => kind === "주민등록번호" || kind === "카드번호");

export type Rejection =
  | {
      ok: false;
      reason: "empty" | "too_long" | "crisis" | "banned" | "contact" | "secret_number" | "no_credit";
    }
  | { ok: false; reason: "pii"; kinds: PiiKind[] };

/** 보낼 수 없는 질문이면 이유를, 보내도 되면 null을 돌려준다. */
export function screenQuestion(input: {
  text: string;
  credits: number;
  piiConfirmed: boolean;
}): Rejection | null {
  const text = visible(input.text);
  if (!text) return { ok: false, reason: "empty" };
  if (text.length > MAX_QUESTION_LENGTH) return { ok: false, reason: "too_long" };

  // 상담 안내가 먼저다. 크레딧이 없거나 욕설이 섞여도 번호는 보여야 한다.
  const safety = checkText(text);
  if (safety.crisis) return { ok: false, reason: "crisis" };
  if (safety.banned) return { ok: false, reason: "banned" };
  if (isLure(text)) return { ok: false, reason: "contact" };
  if (hasSecretNumber(safety.pii)) return { ok: false, reason: "secret_number" };
  if (input.credits < 1) return { ok: false, reason: "no_credit" };
  if (safety.pii.length > 0 && !input.piiConfirmed) {
    return { ok: false, reason: "pii", kinds: safety.pii };
  }
  return null;
}

export type AnswerRejection = "empty" | "too_short" | "too_long" | "crisis" | "banned" | "contact";

/** 띄어쓰기, 문장 부호, "ㅋㅋ" 같은 낱자, 한글 채움 문자처럼 보이지 않는 글자를 뺀 알맹이. */
const core = (text: string) =>
  text.replace(/[\s\p{P}\p{S}\p{C}\p{Default_Ignorable_Code_Point}ㄱ-ㅎㅏ-ㅣ]/gu, "");
/** 들어 있는 이모지의 종류. 이모지도 기호라서 알맹이에는 남지 않는다. */
const emojis = (text: string) =>
  [...new Set(text.match(/\p{Extended_Pictographic}/gu))].join("");

/** 문장 부호나 띄어쓰기, 이모지 개수만 바꾼 답은 같은 답으로 본다. */
export const sameAnswer = (a: string, b: string) =>
  (core(a) || emojis(a)) === (core(b) || emojis(b));

/** 보낼 수 없는 답변이면 이유를, 보내도 되면 null을 돌려준다. */
export function screenAnswer(raw: string): AnswerRejection | null {
  const text = visible(raw);
  if (!text) return "empty";
  if (text.length > MAX_ANSWER_LENGTH) return "too_long";
  const safety = checkText(text);
  if (safety.crisis) return "crisis";
  if (safety.banned) return "banned";
  // 주소는 막지 않는다. 가게 위치를 알려 주는 답이 걸린다.
  if (safety.pii.some((kind) => kind !== "주소") || hasContact(text)) return "contact";
  if ([...core(text)].length < 2 && !emojis(text)) return "too_short";
  return null;
}

/**
 * 몇 명이 신고했는지 센다. 한 사람이 여러 번 해도, 같은 네트워크에서 여러 계정으로 해도 한 명이다.
 */
export function countReporters(reports: { reporterId: string; network?: string }[]): number {
  const seen = new Set<string>();
  let people = 0;
  for (const { reporterId, network } of reports) {
    const known = seen.has(reporterId) || (network !== undefined && seen.has(network));
    seen.add(reporterId);
    if (network !== undefined) seen.add(network);
    if (!known) people += 1;
  }
  return people;
}

/**
 * 7일 동안 신고한 사람 수에 따라 답변을 막는 시간. 숫자가 막 바뀌었을 때만 부른다.
 * 4명째에는 이미 걸린 제한을 늘리지 않는다.
 */
export function blockMsFor(reporters: number): number {
  const day = 24 * 60 * 60 * 1000;
  if (reporters >= 5) return 7 * day;
  if (reporters === 3) return day;
  return 0;
}

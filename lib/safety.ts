/**
 * 입력 검사. 화면과 서버가 같은 함수를 쓴다.
 * 화면 검사는 안내용이고, 실제 차단은 서버에서 다시 한다.
 */

export type PiiKind = "전화번호" | "주민등록번호" | "이메일" | "카드번호" | "주소";

export type SafetyResult = {
  crisis: boolean;
  banned: boolean;
  pii: PiiKind[];
};

// 띄어쓰기를 지우면 "여자 살 빼는 법", "혼자 해도 돼"가 걸려서 이 둘은 원문에서 찾는다.
const CRISIS_WORD = [
  /(?<![혼각남여환])자살(?!골)/,
  /(?<![혼각남여환의과피모부기저학투감숫글문])자해(?!석)/,
];

const CRISIS = [
  /죽고싶/,
  /죽어버리고싶/,
  /살기싫/,
  /살고싶지않/,
  /목숨을?끊/,
  /극단적선택/,
  /뛰어내리고싶/,
  /손목을?긋/,
  /유서를?(쓰|썼|써)/,
  /사라지고싶/,
];

// "다시 발표", "아저씨 발", "병신년(丙申年)"처럼 멀쩡한 말이 걸리지 않게 앞뒤를 본다.
const BANNED = [
  /(?<![가-힣\d])시발(?!점|역|택시|자동차|주자)/,
  /(?<!저|가|날|솜|불)씨발(?!라)/,
  /(?<!저|가)씹(?=새|년|놈|창|덕|할)/,
  /ㅅㅂ|ㅆㅂ|ㅂㅅ|ㅄ|ㅈㄹ|ㅗㅗ/,
  /병신(?!년\s*(\d|새해|에|의|생))/,
  /개(새끼|색기|색끼|쉐이|같은년|같은놈)/,
  /좆|존나게?패|좃같/,
  /지랄/,
  /(?<!그)엠창|느금마|니애미|니에미|니미럴/,
  /미친(년|놈|새끼)/,
  /걸레년|창녀|화냥년/,
  // 혐오
  /한남충|김치녀|된장녀|맘충|급식충|틀딱|짱깨|쪽바리|깜둥이|흑형|똥남아|장애인새끼|홍어새끼/,
  // 성적 표현
  /섹스|쎅스|야동|야사|자위행위|딸딸이|보지년|보지빨|자지빨|떡치|조건만남|원나잇|몸캠/,
  /\b(fuck|fucking|shit|bitch|nigger|faggot|cunt|porn|sex)\b/,
];

const PII: [PiiKind, RegExp][] = [
  ["주민등록번호", /(?<!\d)\d{6}\s?-?\s?[1-8]\d{6}(?!\d)/],
  ["카드번호", /(?<!\d)(?:\d{4}[-\s]?){3}\d{4}(?!\d)/],
  ["전화번호", /(?<!\d)01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/],
  ["전화번호", /(?<!\d)0\d{1,2}[-.)\s]\s?\d{3,4}[-.\s]\d{4}(?!\d)/],
  ["이메일", /[\w.+-]+@[\w-]+\.[\w.-]+/],
  ["주소", /[가-힣]+(시|군|구|읍|면)\s+[가-힣\d]+(로|길)\s?\d+/],
  ["주소", /[가-힣]+(시|군|구)\s+[가-힣\d]+(동|읍|면|리)\s?\d+(-\d+)?/],
  ["주소", /\d{1,4}동\s?\d{1,4}호/],
];

// 답변과 모델 이름에서 따로 연락하자는 글을 막는다.
const APP = "(?:카카오톡|카톡|라인|텔레그램|텔레|인스타그램|인스타|디스코드|디코|위챗|스냅챗)";
const CONTACT = [
  /https?:\/\/|www\./i,
  /(?<![a-z0-9@])[a-z0-9-]+\.(?:com|net|org|kr|io|me|gg|ly|link|site|xyz|app|tv|shop)(?![a-z0-9])/i,
  /오픈\s?(?:채팅|카톡|톡)|오카방/,
  /(?<![\w.])@[a-z0-9_.]{4,}/i,
  new RegExp(`${APP}\\s*(?:아이디|id|계정)\\s*[:은는]?\\s*[a-z0-9_.]{3,}`, "i"),
  new RegExp(`${APP}\\s*:\\s*[a-z0-9_.]{3,}`, "i"),
  new RegExp(`${APP}\\s*(?=[a-z0-9_.]*[a-z])(?=[a-z0-9_.]*[\\d_])[a-z0-9_.]{4,}`, "i"),
];

/** 전각 글자를 반각으로 바꾼다. NFKC는 "ㅅ" 같은 낱자모까지 바꿔서 쓰지 않는다. */
function normalize(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, "");
}

/** "시 발", "시.발", "시1발"처럼 끼워 넣은 글자를 걷어 낸다. */
function variants(raw: string): string[] {
  const text = raw.toLowerCase();
  // 한 글자씩 띄어 쓴 경우만 붙인다. 전부 붙이면 "다시 발표"가 걸린다.
  const joined = text.replace(
    /(?<![^\s])(?:[가-힣ㄱ-ㅎ]\s+)+[가-힣ㄱ-ㅎ](?![^\s])/g,
    (m) => m.replace(/\s+/g, ""),
  );
  const stripped = joined.replace(
    /(?<=[가-힣ㄱ-ㅎ])[^가-힣ㄱ-ㅎa-z\s]+(?=[가-힣ㄱ-ㅎ])/g,
    "",
  );
  return [text, joined, stripped];
}

export function checkText(raw: string): SafetyResult {
  const text = normalize(raw);
  const forms = variants(text);
  const compact = text.replace(/[^가-힣]/g, "");
  return {
    crisis:
      CRISIS.some((re) => re.test(compact)) ||
      CRISIS_WORD.some((re) => forms.some((f) => re.test(f))),
    banned: BANNED.some((re) => forms.some((f) => re.test(f))),
    pii: [...new Set(PII.filter(([, re]) => re.test(text)).map(([kind]) => kind))],
  };
}

/** 링크나 메신저 아이디가 있는지 본다. */
export function hasContact(raw: string): boolean {
  const text = normalize(raw);
  return CONTACT.some((re) => re.test(text));
}

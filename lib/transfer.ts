/** 이전 코드. 다른 기기에서 넣으면 같은 회원으로 이어진다. 화면과 서버가 같이 쓴다. */

export const CODE_LENGTH = 8;
export const CODE_TTL_MS = 10 * 60 * 1000;
/** 코드로 이은 브라우저는 이만큼 지나야 기록을 모두 지울 수 있다. 그사이 주인이 끊을 수 있다. */
export const ERASE_WAIT_MS = 24 * 60 * 60 * 1000;
/** 0과 O, 1과 I와 L처럼 헷갈리는 글자는 뺐다. */
export const CODE_LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ23456789";

/** 소문자, 띄어쓰기, 줄표를 섞어 넣어도 된다. */
export const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "");

export const showCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

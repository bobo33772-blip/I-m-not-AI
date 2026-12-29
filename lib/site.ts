/** 약관과 개인정보 처리방침에 들어가는 운영 정보. 이메일은 저장소에 적지 않고 배포할 때 넣는다. */

export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || null;

/** 약관과 처리방침을 마지막으로 바꾼 날. 내용을 고치면 같이 고친다. */
export const POLICY_DATE = "2026년 12월 30일";

/** Convex 운영 서버를 만든 곳. 만든 뒤에는 옮길 수 없다. 다른 곳에 만들었으면 고친다. */
export const SERVER_LOCATION = "미국(버지니아)";

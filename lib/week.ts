const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** 랭킹의 한 주. 한국 시각 월요일 0시에 바뀐다. 1970년 1월 1일은 목요일이라 사흘을 더한다. */
export const weekOf = (ms: number) => Math.floor((ms + 9 * HOUR + 3 * DAY) / (7 * DAY));

export const weekStart = (week: number) => week * 7 * DAY - 3 * DAY - 9 * HOUR;

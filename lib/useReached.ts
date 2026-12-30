import { useEffect, useState } from "react";

const HOUR = 60 * 60 * 1000;

/** 그 시각이 됐는지. 되면 화면을 다시 그린다. 정말 됐는지는 서버가 다시 확인한다. */
export function useReached(at: number | null): boolean {
  const [now, setNow] = useState(() => Date.now());
  const reached = at === null || at <= now;
  useEffect(() => {
    if (reached) return;
    // 타이머는 24일을 넘기면 바로 울린다. 먼 시각은 한 시간마다 다시 본다.
    const timer = setTimeout(() => setNow(Date.now()), Math.min(at - Date.now() + 50, HOUR));
    return () => clearTimeout(timer);
  }, [at, reached, now]);
  return reached;
}

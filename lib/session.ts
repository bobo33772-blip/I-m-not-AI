"use client";

import { useSyncExternalStore } from "react";

/**
 * 로그인 대신 쓰는 브라우저 세션. 추측할 수 없는 값이고, 가진 사람이 곧 주인이다.
 * 첫 안내에서 시작하기를 누르기 전에는 만들지 않는다.
 */

const KEY = "nae-ai-imda:session";
const listeners = new Set<() => void>();
let memory: string | null = null;

function read(): string | null {
  try {
    return localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory; // 저장소가 막힌 브라우저에서는 탭을 닫을 때까지만 쓴다.
  }
}

export function createSession(): string {
  const existing = read();
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const session = existing ?? [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  memory = session;
  try {
    // 다른 탭에서 기록을 지웠으면 이 탭의 memory에만 남아 있다. 있던 값도 다시 저장한다.
    localStorage.setItem(KEY, session);
  } catch {
    // memory에 남아 있다.
  }
  listeners.forEach((l) => l());
  return session;
}

/** 서버에서 기록을 지운 뒤에 부른다. 다음에 시작하면 새 세션을 만든다. */
export function forgetSession() {
  memory = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 저장소가 막혀 있으면 남은 것도 없다.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** undefined는 서버 렌더링 중, null은 아직 시작하지 않은 브라우저다. */
export function useSession(): string | null | undefined {
  return useSyncExternalStore<string | null | undefined>(subscribe, read, () => undefined);
}

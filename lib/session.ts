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
  if (existing) return existing;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  memory = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(KEY, memory);
  } catch {
    // memory에 남아 있다.
  }
  listeners.forEach((l) => l());
  return memory;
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

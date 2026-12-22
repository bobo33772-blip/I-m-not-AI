"use client";

import { useSyncExternalStore } from "react";
import * as rules from "./rules";
import type { AskResult, ChatState } from "./rules";

/**
 * 1단계 임시 저장소. 이 브라우저의 localStorage에만 저장한다.
 * 저장 방식이 정해지면 이 파일만 서버 호출로 바꾼다. 화면은 아래 함수만 쓴다.
 */

const KEY = "nae-ai-imda:v1";
type Snapshot = ChatState & { ready: boolean };

const serverSnapshot: Snapshot = { ...rules.initialState, ready: false };
let snapshot: Snapshot = serverSnapshot;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function read(): ChatState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...rules.initialState, ...(JSON.parse(raw) as ChatState) };
  } catch {
    // 저장소가 막혔거나 값이 깨졌으면 처음 상태로 시작한다.
  }
  return rules.initialState;
}

function publish(state: ChatState) {
  snapshot = { ...state, ready: true };
  listeners.forEach((l) => l());
}

function commit(next: ChatState, prev: ChatState) {
  if (next === prev) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 저장에 실패해도 이번 화면에서는 계속 쓸 수 있다.
  }
  publish(next);
}

function current(): ChatState {
  const { onboarded, credits, questions } = snapshot;
  return { onboarded, credits, questions };
}

function sweep() {
  const state = current();
  commit(rules.expire(state, Date.now()), state);
}

function onStorage(e: StorageEvent) {
  if (e.key === KEY || e.key === null) publish(read());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("storage", onStorage);
    timer = setInterval(sweep, 5000);
    queueMicrotask(() => {
      publish(read());
      sweep();
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("storage", onStorage);
      clearInterval(timer);
    }
  };
}

export function useChat(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => serverSnapshot);
}

export async function askQuestion(text: string, piiConfirmed = false): Promise<AskResult> {
  const state = current();
  const [next, result] = rules.ask(state, {
    id: crypto.randomUUID(),
    text,
    now: Date.now(),
    piiConfirmed,
  });
  commit(next, state);
  return result;
}

export async function cancelQuestion(id: string): Promise<void> {
  const state = current();
  commit(rules.cancel(state, id), state);
}

export async function finishOnboarding(): Promise<void> {
  const state = current();
  commit({ ...state, onboarded: true }, state);
}

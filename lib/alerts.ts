"use client";

import { useEffect, useSyncExternalStore } from "react";

/** 질문이나 답이 왔을 때 내는 소리와 진동. 기기마다 다르게 쓰므로 서버가 아니라 브라우저에 저장한다. */

export type Alert = "sound" | "vibrate";

const KEY = "nae-ai-imda:alerts-off";
const listeners = new Set<() => void>();
/** 끈 것만 적는다. 저장소가 막힌 브라우저에서는 탭을 닫을 때까지만 남는다. */
let memory = "";

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}

const isOn = (alert: Alert) => !read().split(",").includes(alert);

function setAlert(alert: Alert, on: boolean) {
  memory = (["sound", "vibrate"] as const).filter((a) => (a === alert ? !on : !isOn(a))).join();
  try {
    localStorage.setItem(KEY, memory);
  } catch {
    // memory에 남아 있다.
  }
  listeners.forEach((l) => l());
  // 켜면 어떤 신호인지 바로 들려준다.
  if (on) ring([alert]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

let audio: AudioContext | null = null;

/**
 * 브라우저는 사용자가 한 번 누르기 전에는 소리를 막는다. 처음 누를 때 풀어 둔다.
 * 손가락은 화면에서 뗄 때부터 누른 것으로 쳐서 pointerdown에서는 풀리지 않는다.
 */
const TOUCHES = ["pointerup", "touchend", "click", "keydown"] as const;

function unlock() {
  audio ??= new AudioContext();
  // 아이폰은 전화가 오거나 화면이 잠기면 suspended가 아니라 interrupted로 멈춘다.
  if (audio.state !== "running") void audio.resume().catch(() => {});
}

/** 멈춰 있으면 다시 켜 보고 울린다. 한참 뒤에 켜지면 이미 늦은 알림이라 울리지 않는다. */
async function sound(ctx: AudioContext) {
  const asked = Date.now();
  if (ctx.state !== "running") await ctx.resume();
  if (Date.now() - asked < 1000) beep(ctx);
}

function beep(ctx: AudioContext) {
  [660, 880].forEach((pitch, i) => {
    const at = ctx.currentTime + i * 0.16;
    const tone = ctx.createOscillator();
    const volume = ctx.createGain();
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
    tone.connect(volume).connect(ctx.destination);
    tone.start(at);
    tone.stop(at + 0.32);
  });
}

export function ring(alerts: Alert[] = ["sound", "vibrate"]) {
  if (alerts.includes("sound") && isOn("sound") && audio) void sound(audio).catch(() => {});
  // 진동도 화면을 한 번 누른 뒤에만 된다.
  const touched = navigator.userActivation?.hasBeenActive ?? true;
  if (alerts.includes("vibrate") && isOn("vibrate") && touched) navigator.vibrate?.([120, 60, 120]);
}

export function useAlerts() {
  const off = useSyncExternalStore(subscribe, read, () => "").split(",");
  // 아이폰과 아이패드의 브라우저에는 진동 기능이 없다.
  const canVibrate = useSyncExternalStore(
    () => () => {},
    () => "vibrate" in navigator,
    () => true,
  );
  useEffect(() => {
    for (const type of TOUCHES) window.addEventListener(type, unlock);
    return () => {
      for (const type of TOUCHES) window.removeEventListener(type, unlock);
    };
  }, []);
  return {
    sound: !off.includes("sound"),
    vibrate: canVibrate && !off.includes("vibrate"),
    canVibrate,
    setAlert,
  };
}

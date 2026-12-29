"use client";

import { useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useRef } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Stroke } from "./drawing";
import type { Model } from "./model";
import { SIGNAL_EVERY_MS, type ReportReason } from "./rules";
import { useSession } from "./session";
import { useStart } from "./useStart";

export type AnswerContent = { text: string } | { strokes: Stroke[] };

/** 창이 닫히는 중에는 웹소켓으로 보낼 수 없어서 HTTP로 알린다. */
function tellLeaving(session: string, page: string) {
  void fetch(`${process.env.NEXT_PUBLIC_CONVEX_URL}/api/mutation`, {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: "work:leaving", args: { session, page }, format: "json" }),
  }).catch(() => {});
}

export function useWork() {
  const session = useSession();
  const state = useQuery(api.work.state, session ? { session } : "skip");
  const { needsWelcome, start } = useStart(session, state);
  const saveModel = useMutation(api.work.saveModel);
  const clockIn = useMutation(api.work.clockIn);
  const clockOut = useMutation(api.work.clockOut);
  const signal = useMutation(api.work.signal);
  const answer = useMutation(api.work.answer);
  const skip = useMutation(api.work.skip);
  const worry = useMutation(api.work.worry);
  const appeal = useMutation(api.work.appeal);

  // 기기 시계가 틀려도 남은 시간이 맞게, 서버 시각과의 차이를 들고 있는다.
  const clockGap = useRef(0);
  const serverNow = useCallback(() => Date.now() + clockGap.current, []);

  // 화면을 열 때마다 새로 붙이는 번호. 비밀 값이 아니라 구분용이다.
  const page = useRef("");
  // 앱 안에서 다른 화면으로 옮겨 가면 pagehide가 오지 않아서 여기서 알린다.
  useEffect(() => {
    if (!session) return;
    const id = Math.random().toString(36).slice(2);
    page.current = id;
    return () => tellLeaving(session, id);
  }, [session]);

  const onDuty = state?.phase === "available" || state?.phase === "busy";
  // 질문이 오면 아래 효과가 다시 돌면서 바로 신호를 보낸다. 서버는 이 신호로 켜진 화면인지 안다.
  const jobId = state?.job?.id;
  useEffect(() => {
    if (!session || !onDuty) return;
    let waiting = false;
    const ping = async () => {
      if (waiting) return; // 끊긴 동안 신호가 쌓이지 않게 한다.
      waiting = true;
      const sent = Date.now();
      try {
        const now = await signal({ session, page: page.current });
        const received = Date.now();
        // 오래 걸린 왕복은 차이를 재기에 부정확하다.
        if (received - sent < 2000) clockGap.current = now - (sent + received) / 2;
      } catch {
        // 다음 신호에서 다시 보낸다.
      } finally {
        waiting = false;
      }
    };
    const onVisible = () => document.visibilityState === "visible" && void ping();
    const onHide = () => tellLeaving(session, page.current);
    void ping();
    const timer = setInterval(ping, SIGNAL_EVERY_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onVisible);
    };
  }, [session, onDuty, jobId, signal]);

  const need = () => {
    if (!session) throw new Error("먼저 시작하기를 눌러 주세요.");
    return session;
  };
  return {
    state,
    needsWelcome,
    start,
    serverNow,
    saveModel: (model: Model) => saveModel({ session: need(), model }),
    clockIn: () => clockIn({ session: need(), page: page.current }),
    clockOut: () => clockOut({ session: need() }),
    answer: (assignmentId: Id<"assignments">, content: AnswerContent) =>
      answer({ session: need(), assignmentId, content }),
    skip: (assignmentId: Id<"assignments">, report: ReportReason | null) =>
      skip({ session: need(), assignmentId, report }),
    worry: (assignmentId: Id<"assignments">) => worry({ session: need(), assignmentId }),
    appeal: () => appeal({ session: need() }),
  };
}

export type Work = ReturnType<typeof useWork>;

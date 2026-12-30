"use client";

import { useEffect, useState } from "react";
import type { DrawingRejection, Stroke } from "@/lib/drawing";
import {
  ANSWER_LIMIT_MS,
  MAX_ANSWER_LENGTH,
  REST_MS,
  type AnswerRejection,
  type ReportReason,
} from "@/lib/rules";
import { visible } from "@/lib/safety";
import type { AnswerContent } from "@/lib/useWork";
import { ReportDialog, WorryDialog } from "./dialogs";
import { DrawingPad } from "./DrawingPad";

type Refusal = AnswerRejection | DrawingRejection | "repeat" | "late" | "drawing_off";

const ERRORS: Record<Refusal | "failed", string> = {
  empty: "답이 비어 있습니다.",
  too_short: "두 글자 이상 써 주세요. ㅋㅋ나 문장 부호만으로는 보낼 수 없습니다.",
  repeat: "조금 전에 보낸 답과 같습니다. 다르게 써 주세요.",
  too_long: `답은 ${MAX_ANSWER_LENGTH}자까지 쓸 수 있습니다.`,
  banned: "욕설, 혐오, 성적인 표현이 있어서 보내지 않았습니다. 고쳐서 다시 보내 주세요.",
  contact:
    "연락처, 링크, 메신저 아이디, 만나자거나 사진을 달라는 말은 보낼 수 없습니다. 빼고 다시 보내 주세요.",
  crisis:
    "자해와 관련된 표현이 있어서 보내지 않았습니다. 힘든 일이 있으면 109나 1577-0199로 전화하세요. 24시간 받습니다.",
  too_simple: "조금만 더 그려 주세요. 점이나 짧은 선만으로는 보낼 수 없습니다.",
  too_big: "그림이 너무 복잡합니다. 전체 지우기를 누르고 다시 그려 주세요.",
  broken: "그림을 읽지 못했습니다. 전체 지우기를 누르고 다시 그려 주세요.",
  drawing_off: "지금은 그림으로 답할 수 없습니다. 글로 답해 주세요.",
  late: "시간이 지나 보내지 못했습니다.",
  failed: "보내지 못했습니다. 다시 눌러 주세요.",
};

export function JobCard({
  text,
  deadline,
  drawing,
  passesLeft,
  serverNow,
  onAnswer,
  onSkip,
  onWorry,
}: {
  text: string;
  deadline: number;
  /** 그림으로 답할 수 있는지. 운영자가 끄면 글만 받는다. */
  drawing: boolean;
  /** 답하지 않고 몇 번 더 넘기면 쉬는지. */
  passesLeft: number;
  serverNow: () => number;
  onAnswer: (content: AnswerContent) => Promise<"ok" | Refusal>;
  onSkip: (report: ReportReason | null) => Promise<unknown>;
  onWorry: () => Promise<unknown>;
}) {
  // 글과 그림을 오가도 쓰던 것이 남는다.
  const [picked, setMode] = useState<"text" | "drawing">("text");
  const mode = drawing ? picked : "text";
  const [draft, setDraft] = useState("");
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [worrying, setWorrying] = useState(false);
  const left = useSecondsLeft(deadline, serverNow);
  const over = left <= 0;
  const empty = mode === "text" ? !visible(draft) : strokes.length === 0;

  async function send() {
    if (busy || over || empty) return;
    setBusy(true);
    setError(null);
    try {
      const result = await onAnswer(mode === "text" ? { text: draft } : { strokes });
      if (result !== "ok") setError(result);
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  async function close(action: () => Promise<unknown>) {
    setReporting(false);
    setWorrying(false);
    setBusy(true);
    try {
      await action();
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="job" aria-label="도착한 질문">
      <div className={left <= 10 ? "timer hurry" : "timer"}>
        <span role="timer" aria-label={`남은 시간 ${left}초`}>
          {left}
        </span>
        <div className="bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.min(1, (left * 1000) / ANSWER_LIMIT_MS)})` }} />
        </div>
      </div>
      <p className="job-text">{text}</p>
      {drawing && (
        <div className="modes" role="group" aria-label="답변 방식">
          {(["text", "drawing"] as const).map((m) => (
            <button
              key={m}
              type="button"
              className="chip"
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                setError(null);
              }}
            >
              {m === "text" ? "글로 답하기" : "그림으로 답하기"}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {mode === "drawing" && (
          <DrawingPad
            strokes={strokes}
            disabled={busy || over}
            onChange={(next) => {
              setStrokes(next);
              setError(null);
            }}
          />
        )}
        <textarea
          // 질문이 오면 바로 쓸 수 있어야 한다. 60초밖에 없다.
          autoFocus
          hidden={mode === "drawing"}
          rows={5}
          value={draft}
          maxLength={MAX_ANSWER_LENGTH}
          aria-label="답변"
          placeholder="AI인 척 답해 주세요"
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
        />
        {error && (
          <p className="error" role="alert">
            {ERRORS[error]}
          </p>
        )}
        <button className="btn primary" disabled={busy || over || empty}>
          답변 보내기
        </button>
        <p className="hint">
          나이, 학교, 사는 곳을 물어도 사실대로 적지 마세요.
          {mode === "text" && (
            <span>
              {draft.length}/{MAX_ANSWER_LENGTH}
            </span>
          )}
        </p>
      </form>
      <div className="job-actions">
        <button className="link" disabled={busy || over} onClick={() => void close(() => onSkip(null))}>
          다른 모델에게 넘기기
        </button>
        <button className="link" disabled={busy || over} onClick={() => setReporting(true)}>
          신고하고 넘기기
        </button>
        <button className="link" disabled={busy || over} onClick={() => setWorrying(true)}>
          질문자가 위험해 보여요
        </button>
      </div>
      {passesLeft <= 2 && (
        <p className="small" role="status">
          {passesLeft === 1 ? "이번에도 답하지 않으면" : `답하지 않은 질문이 ${passesLeft}번 더 이어지면`}{" "}
          {REST_MS / 60_000}분 동안 새 질문이 오지 않습니다.
        </p>
      )}
      {worrying && (
        <WorryDialog onClose={() => setWorrying(false)} onConfirm={() => close(onWorry)} />
      )}
      {reporting && (
        <ReportDialog
          title="이 질문을 신고할까요?"
          onClose={() => setReporting(false)}
          onReport={(reason) => close(() => onSkip(reason))}
        />
      )}
    </section>
  );
}

function useSecondsLeft(deadline: number, serverNow: () => number): number {
  const read = () => Math.max(0, Math.ceil((deadline - serverNow()) / 1000));
  const [left, setLeft] = useState(() => Math.min(ANSWER_LIMIT_MS / 1000, read()));
  useEffect(() => {
    const timer = setInterval(
      () => setLeft(Math.max(0, Math.ceil((deadline - serverNow()) / 1000))),
      200,
    );
    return () => clearInterval(timer);
  }, [deadline, serverNow]);
  return left;
}

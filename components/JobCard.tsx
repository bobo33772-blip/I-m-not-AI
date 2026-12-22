"use client";

import { useEffect, useState } from "react";
import {
  ANSWER_LIMIT_MS,
  MAX_ANSWER_LENGTH,
  type AnswerRejection,
  type ReportReason,
} from "@/lib/rules";
import { ReportDialog } from "./dialogs";

const ERRORS: Record<AnswerRejection | "late" | "failed", string> = {
  empty: "답을 써 주세요.",
  too_long: `답은 ${MAX_ANSWER_LENGTH}자까지 쓸 수 있습니다.`,
  banned: "욕설, 혐오, 성적인 표현이 있어서 보내지 않았습니다. 고쳐서 다시 보내 주세요.",
  contact: "전화번호, 이메일, 링크, 메신저 아이디는 보낼 수 없습니다. 빼고 다시 보내 주세요.",
  crisis:
    "자해와 관련된 표현이 있어서 보내지 않았습니다. 힘든 일이 있으면 109나 1577-0199로 전화하세요. 24시간 받습니다.",
  late: "시간이 지나 보내지 못했습니다.",
  failed: "보내지 못했습니다. 다시 눌러 주세요.",
};

export function JobCard({
  text,
  deadline,
  serverNow,
  onAnswer,
  onSkip,
}: {
  text: string;
  deadline: number;
  serverNow: () => number;
  onAnswer: (text: string) => Promise<"ok" | "late" | AnswerRejection>;
  onSkip: (report: ReportReason | null) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const left = useSecondsLeft(deadline, serverNow);
  const over = left <= 0;

  async function send() {
    if (busy || over || !draft.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await onAnswer(draft);
      if (result !== "ok") setError(result);
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  async function skip(report: ReportReason | null) {
    setReporting(false);
    setBusy(true);
    try {
      await onSkip(report);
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
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          // 질문이 오면 바로 쓸 수 있어야 한다. 60초밖에 없다.
          autoFocus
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
        <p className="hint">
          연락처와 개인정보는 적지 마세요.
          <span>
            {draft.length}/{MAX_ANSWER_LENGTH}
          </span>
        </p>
        {error && (
          <p className="error" role="alert">
            {ERRORS[error]}
          </p>
        )}
        <button className="btn primary" disabled={busy || over || !draft.trim()}>
          답변 보내기
        </button>
      </form>
      <div className="job-actions">
        <button className="link" disabled={busy || over} onClick={() => void skip(null)}>
          다른 모델에게 넘기기
        </button>
        <button className="link" disabled={busy || over} onClick={() => setReporting(true)}>
          신고하고 넘기기
        </button>
      </div>
      {reporting && (
        <ReportDialog
          title="이 질문을 신고할까요?"
          onClose={() => setReporting(false)}
          onReport={(reason) => skip(reason)}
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

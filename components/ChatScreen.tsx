"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MAX_QUESTION_LENGTH, type Question } from "@/lib/rules";
import type { PiiKind } from "@/lib/safety";
import { askQuestion, cancelQuestion, finishOnboarding, useChat } from "@/lib/store";
import { BoxMascot } from "./BoxMascot";
import { CreditDialog, PiiDialog, WelcomeDialog } from "./dialogs";

type Notice = "crisis" | "banned" | null;

export function ChatScreen() {
  const chat = useChat();
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [creditOpen, setCreditOpen] = useState(false);
  const [pii, setPii] = useState<PiiKind[] | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chat.questions.length > 0 || notice) endRef.current?.scrollIntoView({ block: "end" });
  }, [chat.questions.length, notice]);

  async function send(piiConfirmed = false) {
    const lastCredit = chat.credits === 1;
    const result = await askQuestion(draft, piiConfirmed);
    setPii(null);
    if (result.ok) {
      setDraft("");
      setNotice(null);
      if (lastCredit) setCreditOpen(true);
      return;
    }
    switch (result.reason) {
      case "crisis":
        setDraft("");
        setNotice("crisis");
        break;
      case "banned":
        setNotice("banned");
        break;
      case "no_credit":
        setCreditOpen(true);
        break;
      case "pii":
        setPii(result.kinds);
        break;
    }
  }

  const empty = chat.questions.length === 0 && notice !== "crisis";

  return (
    <div className="screen">
      <header className="top">
        <h1 className="brand">내 AI임다</h1>
        <button
          className="credits"
          disabled={!chat.ready}
          aria-label={`남은 크레딧 ${chat.credits}개`}
          onClick={() => chat.credits === 0 && setCreditOpen(true)}
        >
          크레딧 <b>{chat.ready ? chat.credits : "·"}</b>
        </button>
        <Link className="switch" href="/work">
          AI로 일하기
        </Link>
      </header>

      <p className="build-note">만드는 중임다. 답변자 연결은 아직 없어서 질문해도 답이 오지 않습니다.</p>

      <main className={empty ? "log empty" : "log"}>
        {empty ? (
          <div className="hero">
            <BoxMascot size={168} />
            <h2>무엇이든 물어보세요</h2>
            <p>인공지능 0%, 상자 안의 사람 100%</p>
          </div>
        ) : (
          <ol className="turns" aria-live="polite">
            {chat.questions.map((q) => (
              <Turn key={q.id} question={q} />
            ))}
          </ol>
        )}
        {notice === "crisis" && <CrisisCard onClose={() => setNotice(null)} />}
        <div ref={endRef} />
      </main>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {notice === "banned" && (
          <p className="error" role="alert">
            욕설, 혐오, 성적인 표현이 있어서 보내지 않았습니다. 고쳐서 다시 보내 주세요.
          </p>
        )}
        <div className="field">
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            maxLength={MAX_QUESTION_LENGTH}
            placeholder="무엇이든 물어보세요"
            aria-label="질문"
            onChange={(e) => {
              setDraft(e.target.value);
              if (notice === "banned") setNotice(null);
            }}
            onKeyDown={(e) => {
              // 한글 조합 중에 누른 Enter는 글자를 확정하는 키라서 보내지 않는다.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button className="btn primary send" disabled={!chat.ready || !draft.trim()}>
            보내기
          </button>
        </div>
        <p className="hint">
          사람이 읽습니다. 개인정보는 적지 마세요.
          <span>
            {draft.length}/{MAX_QUESTION_LENGTH}
          </span>
        </p>
      </form>

      {chat.ready && !chat.onboarded && <WelcomeDialog onStart={() => void finishOnboarding()} />}
      {creditOpen && <CreditDialog onClose={() => setCreditOpen(false)} />}
      {pii && (
        <PiiDialog
          kinds={pii}
          onEdit={() => {
            setPii(null);
            inputRef.current?.focus();
          }}
          onSend={() => void send(true)}
        />
      )}
    </div>
  );
}

function Turn({ question }: { question: Question }) {
  return (
    <li>
      <p className="ask">{question.text}</p>
      {question.status === "waiting" && (
        <div className="reply">
          <BoxMascot size={52} thinking />
          <div>
            <p className="thinking-text">
              생각 중<span className="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>
            </p>
            <p className="small">
              10분 안에 답이 없으면 크레딧을 돌려드립니다.{" "}
              <button className="link" onClick={() => void cancelQuestion(question.id)}>
                질문 취소
              </button>
            </p>
          </div>
        </div>
      )}
      {question.status === "cancelled" && (
        <p className="closed">질문을 취소했습니다. 크레딧 1개를 돌려드렸습니다.</p>
      )}
      {question.status === "expired" && (
        <p className="closed">상자 안에 아무도 없었습니다. 크레딧 1개를 돌려드렸습니다.</p>
      )}
    </li>
  );
}

function CrisisCard({ onClose }: { onClose: () => void }) {
  return (
    <section className="crisis" role="alert">
      <h2>지금 많이 힘드신가요?</h2>
      <p>
        이 질문은 다른 사용자에게 보내지 않았고, 크레딧도 쓰지 않았습니다. 아래 번호에서 24시간 전문 상담사와
        이야기할 수 있습니다.
      </p>
      <a href="tel:109">
        <b>109</b> 자살예방 상담전화
      </a>
      <a href="tel:1577-0199">
        <b>1577-0199</b> 정신건강 위기상담전화
      </a>
      <p className="small">당장 위험하면 119나 112에 전화하세요.</p>
      <button className="link" onClick={onClose}>
        닫기
      </button>
    </section>
  );
}


"use client";

import { useConvexConnectionState } from "convex/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ring, useAlerts } from "@/lib/alerts";
import { NAMELESS } from "@/lib/model";
import { hasSecretNumber, INITIAL_CREDITS, MAX_QUESTION_LENGTH } from "@/lib/rules";
import { checkText, visible, type PiiKind } from "@/lib/safety";
import { useChat, type ChatQuestion } from "@/lib/useChat";
import type { Id } from "@/convex/_generated/dataModel";
import { BoxMascot } from "./BoxMascot";
import { AnswerCardDialog } from "./CardDialog";
import { CreditDialog, PiiDialog, ReportDialog, WelcomeDialog } from "./dialogs";
import { DrawingView } from "./DrawingView";
import { ModelCard } from "./ModelCard";
import { TopBar } from "./TopBar";

const PRIVACY_HINT = "사람이 읽습니다. 개인정보는 적지 마세요.";

type Notice = "crisis" | "banned" | "contact" | "secret_number" | "too_fast" | "failed" | null;

export function ChatScreen() {
  const chat = useChat();
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [creditOpen, setCreditOpen] = useState(false);
  const [pii, setPii] = useState<PiiKind[] | null>(null);
  const [reporting, setReporting] = useState<Id<"questions"> | null>(null);
  const [sharing, setSharing] = useState<AnsweredQuestion | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const sending = useRef(false);

  const answered = chat.questions.filter((q) => q.status === "answered").length;
  useEffect(() => {
    if (chat.questions.length > 0 || notice) endRef.current?.scrollIntoView({ block: "end" });
  }, [chat.questions.length, answered, notice]);
  useAlerts();
  useAnswerAlert(chat.ready ? answered : null);

  async function send(piiConfirmed = false) {
    // 상담 번호는 서버를 기다리지 않고 바로 보여 준다. 이 글은 서버로 보내지도 않는다.
    const safety = checkText(draft);
    if (safety.crisis) {
      setDraft("");
      setPii(null);
      setNotice("crisis");
      return;
    }
    if (hasSecretNumber(safety.pii)) {
      setNotice("secret_number");
      return;
    }
    // Enter를 연달아 눌러도 같은 질문이 두 번 가지 않게 한다.
    if (sending.current || !visible(draft)) return;
    sending.current = true;
    let result;
    try {
      result = await chat.ask(draft, piiConfirmed);
    } catch {
      setNotice("failed");
      return;
    } finally {
      sending.current = false;
      setPii(null);
    }
    if (result.ok) {
      setDraft("");
      setNotice(null);
      if (result.creditsLeft === 0) setCreditOpen(true);
      return;
    }
    switch (result.reason) {
      case "crisis":
        setDraft("");
        setNotice("crisis");
        break;
      case "banned":
      case "contact":
      case "secret_number":
      case "too_fast":
        setNotice(result.reason);
        break;
      case "no_credit":
        setCreditOpen(true);
        break;
      case "pii":
        setPii(result.kinds);
        break;
    }
  }

  const credits = chat.onboarded ? chat.credits : INITIAL_CREDITS;
  const empty = chat.questions.length === 0 && notice !== "crisis";

  return (
    <div className="screen">
      <TopBar title="내 AI임다">
        <button
          className="credits"
          disabled={!chat.ready}
          onClick={() => credits === 0 && setCreditOpen(true)}
        >
          크레딧 <b>{chat.ready ? credits : "·"}</b>
        </button>
      </TopBar>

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
              <Turn
                key={q.id}
                question={q}
                onCancel={() => void chat.cancel(q.id)}
                onReport={() => setReporting(q.id)}
                onLaugh={() => chat.laugh(q.id)}
                onShare={setSharing}
              />
            ))}
          </ol>
        )}
        {notice === "crisis" && (
          <CrisisCard onClose={() => setNotice(null)}>
            이 질문은 다른 사용자에게 보내지 않았고, 크레딧도 쓰지 않았습니다.
          </CrisisCard>
        )}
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
        {notice === "contact" && (
          <p className="error" role="alert">
            만나자거나 연락처, 사진을 달라는 말과 링크, 메신저 아이디는 보낼 수 없습니다. 크레딧은 쓰지
            않았습니다.
          </p>
        )}
        {notice === "secret_number" && (
          <p className="error" role="alert">
            주민등록번호나 카드번호처럼 보이는 숫자가 있어서 보내지 않았습니다. 모르는 사람이 읽는 곳이니 빼고
            다시 보내 주세요.
          </p>
        )}
        {notice === "too_fast" && (
          <p className="error" role="alert">
            질문이 너무 빨리 왔습니다. 잠시 뒤에 다시 보내 주세요. 크레딧은 쓰지 않았습니다.
          </p>
        )}
        {notice === "failed" && (
          <p className="error" role="alert">
            보내지 못했습니다. 잠시 뒤에 다시 보내 주세요.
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
              if (notice !== "crisis") setNotice(null);
            }}
            onKeyDown={(e) => {
              // 한글 조합 중에 누른 Enter는 글자를 확정하는 키라서 보내지 않는다.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button className="btn primary send" disabled={!chat.onboarded || !visible(draft)}>
            보내기
          </button>
        </div>
        <p className="hint">
          {chat.onboarded ? <ConnectionHint /> : PRIVACY_HINT}
          <span>
            {draft.length}/{MAX_QUESTION_LENGTH}
          </span>
        </p>
      </form>

      {chat.needsWelcome && <WelcomeDialog onStart={chat.start} />}
      {creditOpen && <CreditDialog onClose={() => setCreditOpen(false)} />}
      {reporting && (
        <ReportDialog
          title="이 답변을 신고할까요?"
          onClose={() => setReporting(null)}
          onReport={async (reason) => {
            await chat.report(reporting, reason);
            setReporting(null);
          }}
        />
      )}
      {sharing && <AnswerCardDialog question={sharing} onClose={() => setSharing(null)} />}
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

/** 접속 상태를 읽으면 바로 연결을 시도한다. 빌드 중에 연결하지 않게 시작한 뒤에만 그린다. */
function ConnectionHint() {
  const { isWebSocketConnected } = useConvexConnectionState();
  return isWebSocketConnected ? PRIVACY_HINT : "서버에 연결하는 중입니다. 연결되면 보냅니다.";
}

/** 다른 창을 보는 사이 답이 오면 소리와 탭 제목으로 알린다. */
function useAnswerAlert(answered: number | null) {
  const before = useRef<number | null>(null);
  useEffect(() => {
    const arrived = before.current !== null && answered !== null && answered > before.current;
    before.current = answered;
    if (!arrived || document.visibilityState === "visible") return;
    ring();
    const title = document.title;
    document.title = "답변 도착! | 내 AI임다";
    const restore = () => {
      document.title = title;
      document.removeEventListener("visibilitychange", restore);
    };
    document.addEventListener("visibilitychange", restore);
    return restore;
  }, [answered]);
}

type AnsweredQuestion = ChatQuestion & {
  answer: Exclude<ChatQuestion["answer"], null | "reported">;
};

function Turn({
  question,
  onCancel,
  onReport,
  onLaugh,
  onShare,
}: {
  question: ChatQuestion;
  onCancel: () => void;
  onReport: () => void;
  onLaugh: () => Promise<unknown>;
  onShare: (question: AnsweredQuestion) => void;
}) {
  const { answer, status } = question;
  return (
    <li>
      <p className="ask">{question.text}</p>
      {(status === "waiting" || status === "assigned") && (
        <div className="reply">
          <BoxMascot size={52} thinking />
          <div>
            <p className="thinking-text">
              생각 중<span className="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>
            </p>
            <p className="small">
              10분 안에 답이 없으면 크레딧을 돌려드립니다.{" "}
              <button className="link" onClick={onCancel}>
                질문 취소
              </button>
            </p>
          </div>
        </div>
      )}
      {answer === "reported" && <p className="closed">신고한 답변이라 숨겼습니다.</p>}
      {answer && answer !== "reported" && (
        <div className="reply answered">
          <BoxMascot size={52} />
          <div>
            <ModelCard model={answer.model} />
            {answer.text === null ? (
              <DrawingView questionId={question.id} by={answer.model.name ?? NAMELESS} />
            ) : (
              <p className="answer">{answer.text}</p>
            )}
            <div className="answer-actions">
              <LaughButton laughed={answer.laughed} onLaugh={onLaugh} />
              <button className="chip" onClick={() => onShare({ ...question, answer })}>
                카드 만들기
              </button>
              <button className="link small" onClick={onReport}>
                신고
              </button>
            </div>
          </div>
        </div>
      )}
      {status === "cancelled" && (
        <p className="closed">질문을 취소했습니다. 크레딧 1개를 돌려드렸습니다.</p>
      )}
      {status === "worried" && (
        <CrisisCard>
          질문을 읽은 사람이 걱정된다고 해서 답 대신 이 안내를 보여 드립니다. 크레딧 1개는 돌려드렸습니다.
        </CrisisCard>
      )}
      {status === "expired" && (
        <p className="closed">상자 안에 아무도 없었습니다. 크레딧 1개를 돌려드렸습니다.</p>
      )}
    </li>
  );
}

function LaughButton({ laughed, onLaugh }: { laughed: boolean; onLaugh: () => Promise<unknown> }) {
  const [sent, setSent] = useState(false);
  const on = laughed || sent;
  return (
    <button
      className="chip"
      aria-pressed={on}
      onClick={() => {
        if (on) return;
        setSent(true);
        onLaugh().catch(() => setSent(false));
      }}
    >
      웃겼슴다
    </button>
  );
}

function CrisisCard({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <section className="crisis" role="alert">
      <h2>지금 많이 힘드신가요?</h2>
      <p>
        {children} 아래 번호에서 24시간 전문 상담사와 이야기할 수 있습니다.
      </p>
      <a href="tel:109">
        <b>109</b> 자살예방 상담전화
      </a>
      <a href="tel:1577-0199">
        <b>1577-0199</b> 정신건강 위기상담전화
      </a>
      <p className="small">당장 위험하면 119나 112에 전화하세요.</p>
      {onClose && (
        <button className="link" onClick={onClose}>
          닫기
        </button>
      )}
    </section>
  );
}


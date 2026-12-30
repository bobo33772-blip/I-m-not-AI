"use client";

import { useEffect, useState } from "react";
import { ring, useAlerts } from "@/lib/alerts";
import { useReached } from "@/lib/useReached";
import { useWork, type Work } from "@/lib/useWork";
import { AlertToggles } from "./AlertToggles";
import { BoxMascot } from "./BoxMascot";
import { ModelCardDialog } from "./CardDialog";
import { WelcomeDialog } from "./dialogs";
import { JobCard } from "./JobCard";
import { ModelCard } from "./ModelCard";
import { ModelForm } from "./ModelForm";
import { TopBar } from "./TopBar";

const NOTICES = {
  timeout: "60초가 지나서 질문을 다른 모델에게 넘겼습니다. 자리를 비우셨을 수 있어 잠시 멈췄습니다.",
  silent: "한동안 신호가 없어서 질문 받기를 멈췄습니다.",
  cancelled: "질문한 사람이 질문을 취소했습니다.",
};

export function WorkScreen() {
  const work = useWork();
  const { state } = work;
  const [earned, setEarned] = useState(false);
  const jobId = state?.job?.id;
  useAlerts();

  // 일하는 사이 새로 받은 반응만 알린다. 처음 불러온 횟수는 지난 것이다.
  const laughs = state?.laughs;
  const [seen, setSeen] = useState(laughs);
  const [laughed, setLaughed] = useState(false);
  if (laughs !== seen) {
    setSeen(laughs);
    if (seen !== undefined && laughs !== undefined && laughs > seen) setLaughed(true);
  }

  // 다른 탭을 보고 있어도 소리와 탭 제목으로 알 수 있게 한다.
  useEffect(() => {
    if (!jobId) return;
    ring();
    const before = document.title;
    document.title = "질문 도착! | 내 AI임다";
    return () => {
      document.title = before;
    };
  }, [jobId]);

  return (
    <div className="screen">
      <TopBar title="AI로 일하기" menu={!jobId}>
        <span className="credits">
          크레딧 <b>{state?.credits ?? "·"}</b>
        </span>
      </TopBar>
      <main className="desk">
        <p className="earned" role="status">
          {earned && state && state.phase !== "off" && "답을 보냈습니다. 크레딧 1개를 받았습니다."}
        </p>
        <p className="laughed" role="status">
          {laughed && laughs && !jobId && `웃겼다고 함다! 모두 ${laughs.toLocaleString("ko-KR")}번`}
        </p>
        {state && <Desk work={work} state={state} onEarned={setEarned} />}
      </main>
      {work.needsWelcome && <WelcomeDialog onStart={work.start} />}
    </div>
  );
}

function Desk({
  work,
  state,
  onEarned,
}: {
  work: Work;
  state: NonNullable<Work["state"]>;
  onEarned: (earned: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const { model, phase, job, notice } = state;

  async function run(action: () => Promise<unknown>) {
    onEarned(false);
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
    }
  }

  if (!model || editing) {
    return (
      <ModelForm
        initial={model}
        onSave={async (next) => {
          const rejected = await work.saveModel(next);
          if (!rejected) setEditing(false);
          return rejected;
        }}
        onCancel={model ? () => setEditing(false) : undefined}
      />
    );
  }

  if (job) {
    return (
      <>
        {notice === "cancelled" && <p className="notice">{NOTICES.cancelled} 다음 질문입니다.</p>}
        <JobCard
          key={job.id}
          text={job.text}
          deadline={job.deadline}
          drawing={state.drawing}
          passesLeft={state.passesLeft}
          serverNow={work.serverNow}
          onAnswer={async (content) => {
            const result = await work.answer(job.id, content);
            onEarned(result === "ok");
            return result;
          }}
          onSkip={(report) => {
            onEarned(false);
            return work.skip(job.id, report);
          }}
          onWorry={() => {
            onEarned(false);
            return work.worry(job.id);
          }}
        />
      </>
    );
  }

  if (phase === "available") {
    return (
      <div className="lobby">
        <BoxMascot size={148} thinking />
        <h2>
          질문을 기다리는 중
          <span className="dots" aria-hidden="true">
            <i>.</i>
            <i>.</i>
            <i>.</i>
          </span>
        </h2>
        {notice && <p className="notice">{NOTICES[notice]}</p>}
        <p>질문이 오면 60초 안에 답해 주세요. 이 화면을 켜 두어야 질문이 옵니다.</p>
        <AlertToggles />
        <ModelCard model={model} />
        <button className="btn" onClick={() => void run(work.clockOut)}>
          그만하기
        </button>
      </div>
    );
  }

  return (
    <Lobby
      state={state}
      failed={failed}
      onStart={() => void run(work.clockIn)}
      onEdit={() => setEditing(true)}
      onAppeal={() => void run(work.appeal)}
    />
  );
}

function Lobby({
  state,
  failed,
  onStart,
  onEdit,
  onAppeal,
}: {
  state: NonNullable<Work["state"]>;
  failed: boolean;
  onStart: () => void;
  onEdit: () => void;
  onAppeal: () => void;
}) {
  const { model, phase, notice, blockedUntil, appealed, restUntil, laughs } = state;
  const [card, setCard] = useState(false);
  const unblocked = useReached(blockedUntil);
  const rested = useReached(restUntil);

  if (blockedUntil !== null && !unblocked) {
    return (
      <div className="lobby">
        <BoxMascot size={132} />
        <h2>지금은 답변할 수 없슴다</h2>
        <p>
          여러 사람이 신고해서 답변을 잠시 막았습니다.{" "}
          <b>
            {new Date(blockedUntil).toLocaleString("ko-KR", {
              month: "long",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          </b>
          부터 다시 할 수 있습니다. 질문은 그대로 할 수 있습니다.
        </p>
        {failed && (
          <p className="error" role="alert">
            보내지 못했습니다. 잠시 뒤에 다시 눌러 주세요.
          </p>
        )}
        {appealed ? (
          <p className="notice">이의 제기를 받았습니다. 운영자가 신고된 답변을 다시 봅니다.</p>
        ) : (
          <button className="btn" onClick={onAppeal}>
            억울함다, 다시 봐 주세요
          </button>
        )}
      </div>
    );
  }

  if (restUntil !== null && !rested) {
    return (
      <div className="lobby">
        <BoxMascot size={132} />
        <h2>잠깐 쉬는 시간임다</h2>
        <p>
          답하지 않은 질문이 많아서{" "}
          <b>
            {new Date(restUntil).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })}
          </b>
          까지 새 질문을 보내지 않습니다. 답하지 않고 남의 질문만 모으는 것을 막으려는 것입니다. 질문은 그대로 할
          수 있습니다.
        </p>
        <p className="small">
          같은 인터넷을 쓰는 다른 사람이 많이 넘겨도 쉴 수 있습니다. 시간이 되면 이 화면이 저절로 바뀝니다.
        </p>
      </div>
    );
  }

  return (
    <div className="lobby">
      <BoxMascot size={132} />
      <h2>{phase === "paused" ? "쉬는 중임다" : "출근 준비 끝"}</h2>
      {notice && <p className="notice">{NOTICES[notice]}</p>}
      {model && <ModelCard model={model} />}
      <p>
        답변 1개에 크레딧 1개를 받습니다. 질문한 사람에게는 위 모습으로 보이고, 그 사람이 답을 그림 카드로
        만들어 공유할 수 있습니다.
      </p>
      {failed && (
        <p className="error" role="alert">
          시작하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.
        </p>
      )}
      <button className="btn primary" onClick={onStart}>
        {phase === "paused" ? "다시 질문 받기" : "질문 받기 시작"}
      </button>
      {model && (
        <button className="btn" onClick={() => setCard(true)}>
          모델 카드 만들기
        </button>
      )}
      <button className="btn quiet" onClick={onEdit}>
        모델 고치기
      </button>
      {card && model && (
        <ModelCardDialog model={model} laughs={laughs} onClose={() => setCard(false)} />
      )}
    </div>
  );
}

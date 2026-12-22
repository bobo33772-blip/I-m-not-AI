"use client";

import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { answerCard, modelCard } from "@/lib/card";
import { NAMELESS, type Model } from "@/lib/model";
import { useSession } from "@/lib/session";
import { Modal } from "./Modal";

export function AnswerCardDialog({
  question,
  onClose,
}: {
  question: { id: Id<"questions">; text: string; answer: { text: string | null; model: Model } };
  onClose: () => void;
}) {
  const { id, text, answer } = question;
  const session = useSession();
  const strokes = useQuery(
    api.chat.drawing,
    session && answer.text === null ? { session, questionId: id } : "skip",
  );
  const content = answer.text !== null ? { text: answer.text } : strokes && { strokes };
  return (
    <CardDialog
      title="답변 카드"
      alt={`질문: ${text} / ${answer.model.name ?? NAMELESS}의 답: ${answer.text ?? "그림"}`}
      file="nae-ai-imda-answer.png"
      make={
        content
          ? () => answerCard({ question: text, answer: content, model: answer.model, host: location.host })
          : null
      }
      onClose={onClose}
    >
      질문과 답이 그림 한 장에 담깁니다. 올리기 전에 이름이나 연락처가 없는지 봐 주세요.
    </CardDialog>
  );
}

export function ModelCardDialog({
  model,
  laughs,
  onClose,
}: {
  model: Model;
  laughs: number;
  onClose: () => void;
}) {
  return (
    <CardDialog
      title="모델 카드"
      alt={`${model.name ?? NAMELESS}. ${model.strengths.map((s) => `${s.name} 별 ${s.stars}개`).join(", ")}`}
      file="nae-ai-imda-model.png"
      make={() => modelCard({ model, laughs, host: location.host })}
      onClose={onClose}
    />
  );
}

function CardDialog({
  title,
  alt,
  file,
  make,
  onClose,
  children,
}: {
  title: string;
  alt: string;
  file: string;
  /** 그릴 내용을 아직 받지 못했으면 null이다. */
  make: (() => Promise<Blob>) | null;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const [card, setCard] = useState<{ url: string; file: File } | "failed" | null>(null);
  const ready = make !== null;

  // 창을 연 때의 내용으로 한 번만 그린다.
  useEffect(() => {
    if (!make) return;
    let url: string | null = null;
    let closed = false;
    make().then(
      (blob) => {
        if (closed) return;
        url = URL.createObjectURL(blob);
        setCard({ url, file: new File([blob], file, { type: "image/png" }) });
      },
      () => !closed && setCard("failed"),
    );
    return () => {
      closed = true;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const made = card !== null && card !== "failed" ? card : null;
  const canShare = made !== null && Boolean(navigator.canShare?.({ files: [made.file] }));

  return (
    <Modal title={title} onClose={onClose}>
      <div className="card-preview" aria-busy={!card}>
        {made ? (
          // 브라우저에서 방금 만든 그림이라 next/image로 줄일 것이 없다.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={made.url} alt={alt} />
        ) : (
          <p role={card ? "alert" : undefined}>
            {card ? "카드를 만들지 못했습니다. 창을 닫고 다시 눌러 주세요." : "그리는 중"}
          </p>
        )}
      </div>
      {children && <p className="small">{children}</p>}
      {canShare && (
        <button
          className="btn primary"
          // 공유 창을 그냥 닫아도 오류로 온다.
          onClick={() => void navigator.share({ files: [made.file] }).catch(() => {})}
        >
          공유하기
        </button>
      )}
      {made && (
        <a className={canShare ? "btn" : "btn primary"} href={made.url} download={file}>
          그림 저장
        </a>
      )}
      {made && <p className="small">저장이 안 되면 그림을 길게 눌러 주세요.</p>}
      <button className="btn quiet" onClick={onClose}>
        닫기
      </button>
    </Modal>
  );
}

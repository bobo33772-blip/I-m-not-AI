"use client";

import Link from "next/link";
import { useState } from "react";
import { REPORT_REASONS, type ReportReason } from "@/lib/rules";
import type { PiiKind } from "@/lib/safety";
import { BoxMascot } from "./BoxMascot";
import { Modal } from "./Modal";

export function WelcomeDialog({ onStart }: { onStart: () => Promise<"ok" | "busy"> }) {
  const [adult, setAdult] = useState(false);
  const [state, setState] = useState<"idle" | "starting" | "busy" | "failed">("idle");

  async function start() {
    setState("starting");
    try {
      if ((await onStart()) === "busy") setState("busy");
    } catch {
      setState("failed");
    }
  }

  return (
    <Modal title="사실 저, AI 아님다">
      <BoxMascot size={104} />
      <p>상자 안에 사람이 있습니다. 질문하면 지금 접속해 있는 다른 사용자가 읽고 직접 답합니다.</p>
      <ul>
        <li>이름, 전화번호, 주소, 비밀 이야기는 적지 마세요. 모르는 사람이 읽습니다.</li>
        <li>답이 맞는지는 아무도 책임지지 않습니다. 재미로만 봐 주세요.</li>
      </ul>
      <label className="check">
        <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
        만 14세 이상입니다
      </label>
      {state === "failed" && (
        <p className="error" role="alert">
          시작하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.
        </p>
      )}
      {state === "busy" && (
        <p className="error" role="alert">
          같은 인터넷에서 새로 들어온 사람이 많습니다. 몇 분 뒤에 다시 누르거나, 와이파이를 끄고 눌러
          주세요.
        </p>
      )}
      <button
        className="btn primary"
        disabled={!adult || state === "starting"}
        onClick={() => void start()}
      >
        알겠슴다, 시작하기
      </button>
    </Modal>
  );
}

export function CreditDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="크레딧이 부족합니다." onClose={onClose}>
      <p>질문 1개에 크레딧 1개를 씁니다. 다른 사람의 질문에 답하면 1개를 받습니다.</p>
      {/* 화면을 옮겨도 이 화면은 숨은 채 남는다. 닫지 않으면 돌아왔을 때 또 뜬다. */}
      <Link className="btn primary" href="/work" onClick={onClose}>
        직접 AI가 되기
      </Link>
      <button className="btn" disabled>
        크레딧 충전하기 (준비 중)
      </button>
      <button className="btn quiet" onClick={onClose}>
        닫기
      </button>
    </Modal>
  );
}

export function PiiDialog({
  kinds,
  onEdit,
  onSend,
}: {
  kinds: PiiKind[];
  onEdit: () => void;
  onSend: () => void;
}) {
  return (
    <Modal title="개인정보가 들어 있는 것 같슴다" onClose={onEdit}>
      <p>
        <strong>{kinds.join(", ")}</strong>처럼 보이는 내용이 있습니다. 이 질문은 모르는 사람이 읽습니다.
      </p>
      <button className="btn primary" onClick={onEdit}>
        고쳐 쓰기
      </button>
      <button className="btn quiet" onClick={onSend}>
        그대로 보내기
      </button>
    </Modal>
  );
}

export function ReportDialog({
  title,
  onClose,
  onReport,
}: {
  title: string;
  onClose: () => void;
  onReport: (reason: ReportReason) => Promise<unknown>;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "failed">("idle");

  async function report() {
    if (!reason) return;
    setState("sending");
    try {
      await onReport(reason);
    } catch {
      setState("failed");
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <fieldset className="reasons">
        <legend>어떤 점이 문제인가요?</legend>
        {REPORT_REASONS.map((r) => (
          <label key={r} className="check">
            <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} />
            {r}
          </label>
        ))}
      </fieldset>
      {state === "failed" && (
        <p className="error" role="alert">
          신고하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.
        </p>
      )}
      <button
        className="btn primary"
        disabled={!reason || state === "sending"}
        onClick={() => void report()}
      >
        신고하기
      </button>
      <button className="btn quiet" onClick={onClose}>
        취소
      </button>
    </Modal>
  );
}

export function WorryDialog({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: () => Promise<unknown>;
}) {
  return (
    <Modal title="질문자가 걱정되나요?" onClose={onClose}>
      <p>
        죽고 싶다거나 자신을 해치려는 말로 읽히면 눌러 주세요. 답 대신 상담 전화번호가 질문자에게 바로 뜹니다.
        신고로 남지 않고, 누가 눌렀는지도 알리지 않습니다.
      </p>
      <button className="btn primary" onClick={() => void onConfirm()}>
        상담 번호 보여 주기
      </button>
      <button className="btn quiet" onClick={onClose}>
        취소
      </button>
    </Modal>
  );
}

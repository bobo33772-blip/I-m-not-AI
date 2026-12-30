"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cleanCode, CODE_LENGTH, showCode } from "@/lib/transfer";
import { useReached } from "@/lib/useReached";
import { useSettings, type Settings } from "@/lib/useSettings";
import { AlertToggles } from "./AlertToggles";
import { BoxMascot } from "./BoxMascot";
import { ModelCardDialog } from "./CardDialog";
import { WelcomeDialog } from "./dialogs";
import { Modal } from "./Modal";
import { ModelCard } from "./ModelCard";
import { ModelForm } from "./ModelForm";
import { TopBar } from "./TopBar";

export function SettingsScreen() {
  const settings = useSettings();
  const { me } = settings;
  const [editing, setEditing] = useState(false);
  const [card, setCard] = useState(false);
  // 지우는 동안에도 기록이 먼저 사라진다. 첫 안내가 끼어들지 않게 처음부터 켜 둔다.
  const [erase, setErase] = useState<"idle" | "erasing" | "failed" | "done">("idle");
  // 다른 화면으로 가면 이 화면은 숨은 채 남는다. 돌아왔을 때 "지웠슴다"가 또 보이지 않게 한다.
  useEffect(() => () => setErase("idle"), []);

  async function eraseAll() {
    setErase("erasing");
    try {
      await settings.eraseAll();
      setErase("done");
    } catch {
      setErase("failed");
    }
  }

  if (erase === "done") {
    return (
      <div className="screen">
        <TopBar title="설정" />
        <main className="desk">
          <div className="lobby" role="status">
            <BoxMascot size={132} />
            <h2>모두 지웠슴다</h2>
            <p>질문, 크레딧, 모델이 사라졌습니다. 다시 쓰려면 처음부터 시작하면 됩니다.</p>
            <Link className="btn" href="/">
              처음 화면으로
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="screen">
      <TopBar title="설정" />
      <main className="desk">
        {me && editing && (
          <ModelForm
            initial={me.model}
            onSave={async (next) => {
              const rejected = await settings.saveModel(next);
              if (!rejected) setEditing(false);
              return rejected;
            }}
            onCancel={() => setEditing(false)}
          />
        )}
        {me && !editing && (
          <div className="settings">
            <section>
              <h2>내 모델</h2>
              {me.model ? (
                <>
                  <ModelCard model={me.model} />
                  <p className="small">
                    답변 {me.answers.toLocaleString("ko-KR")}개, 웃긴 답{" "}
                    {me.laughs.toLocaleString("ko-KR")}번
                  </p>
                  <div className="pair">
                    <button className="btn" onClick={() => setEditing(true)}>
                      모델 고치기
                    </button>
                    <button className="btn" onClick={() => setCard(true)}>
                      모델 카드
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>아직 모델이 없슴다. 만들면 AI로 일할 수 있습니다.</p>
                  <button className="btn" onClick={() => setEditing(true)}>
                    모델 만들기
                  </button>
                </>
              )}
            </section>
            <section>
              <h2>알림</h2>
              <AlertToggles />
              <p className="small">
                질문이 도착했을 때, 그리고 다른 창을 보는 사이 답이 왔을 때 알립니다. 브라우저를 닫거나
                휴대폰 화면을 끄면 울리지 않습니다. 이 기기에만 저장합니다.
              </p>
            </section>
            <Transfer settings={settings} me={me} />
            <Erase
              after={me.eraseAfter}
              busy={erase === "erasing"}
              failed={erase === "failed"}
              onErase={() => void eraseAll()}
            />
          </div>
        )}
      </main>
      {settings.needsWelcome && erase !== "erasing" && <WelcomeDialog onStart={settings.start} />}
      {card && me?.model && (
        <ModelCardDialog model={me.model} laughs={me.laughs} onClose={() => setCard(false)} />
      )}
    </div>
  );
}

function Erase({
  after,
  busy,
  failed,
  onErase,
}: {
  /** 코드로 이은 브라우저가 지울 수 있게 되는 시각. */
  after: number | null;
  busy: boolean;
  failed: boolean;
  onErase: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const allowed = useReached(after);
  return (
    <section>
      <h2>약관과 내 기록</h2>
      <p>
        <Link href="/terms">이용약관</Link>과 <Link href="/privacy">개인정보 처리방침</Link>에 규칙과
        저장하는 것을 적었습니다.
      </p>
      <button className="btn" disabled={busy || !allowed} onClick={() => setAsking(true)}>
        내 기록 모두 지우기
      </button>
      {after !== null && !allowed && (
        <p className="small">
          코드로 이은 브라우저라서{" "}
          {new Date(after).toLocaleString("ko-KR", {
            month: "long",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })}
          부터 지울 수 있습니다. 코드를 속여서 받은 사람이 바로 지우지 못하게 하려는 것입니다. 먼저 쓰던
          브라우저에서는 지금 지울 수 있습니다.
        </p>
      )}
      {failed && (
        <p className="error" role="alert">
          지우지 못했습니다. 잠시 뒤에 다시 눌러 주세요.
        </p>
      )}
      {asking && (
        <Modal title="정말 모두 지울까요?" onClose={() => setAsking(false)}>
          <p>
            질문, 받은 답, 크레딧, 모델이 사라지고 되돌릴 수 없습니다. 이어 쓰는 다른 기기에서도 함께
            사라집니다.
          </p>
          <p className="small">
            남에게 준 답은 내 모델 이름을 떼고 남습니다. 신고된 글과 웃겼다고 누른 기록도 남습니다. 모두
            쓴 날부터 30일이 지나면 지웁니다.
          </p>
          <button
            className="btn primary"
            onClick={() => {
              setAsking(false);
              onErase();
            }}
          >
            모두 지우기
          </button>
          <button className="btn quiet" onClick={() => setAsking(false)}>
            취소
          </button>
        </Modal>
      )}
    </section>
  );
}

const REDEEM = {
  ok: "이어졌습니다. 이제 두 기기에서 같은 크레딧과 모델, 질문을 씁니다.",
  invalid: "맞지 않거나 시간이 지난 코드입니다. 다른 기기에서 새로 만들어 주세요.",
  same: "이 기기에서 만든 코드입니다. 다른 기기에서 넣어 주세요.",
  too_many: "코드를 너무 많이 넣었습니다. 한 시간쯤 뒤에 다시 해 주세요.",
  failed: "서버에 닿지 못했습니다. 잠시 뒤에 다시 눌러 주세요.",
};

function Transfer({
  settings,
  me: { credits, devices, laterDevices },
}: {
  settings: Settings;
  me: NonNullable<Settings["me"]>;
}) {
  const [made, setMade] = useState<{ code: string; expiresAt: number } | "too_many" | "failed" | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [typed, setTyped] = useState("");
  const [asking, setAsking] = useState<"redeem" | "leave" | null>(null);
  const [result, setResult] = useState<keyof typeof REDEEM | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>, onFail: () => void) {
    setBusy(true);
    try {
      await action();
    } catch {
      onFail();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>다른 기기에서 이어 쓰기</h2>
      <p>
        코드를 만들어 다른 기기의 설정에 넣으면 크레딧, 모델, 지난 질문을 그대로 이어 씁니다. 로그인이
        없어서 브라우저 기록을 지우면 되찾을 수 없습니다.
      </p>
      {made && typeof made === "object" ? (
        <div className="code">
          <output aria-label="이전 코드">{showCode(made.code)}</output>
          <button
            className="btn"
            onClick={() =>
              void navigator.clipboard.writeText(showCode(made.code)).then(
                () => setCopied(true),
                () => {},
              )
            }
          >
            {copied ? "복사했슴다" : "복사"}
          </button>
          <p className="small">
            {new Date(made.expiresAt).toLocaleTimeString("ko-KR", {
              hour: "numeric",
              minute: "2-digit",
            })}
            까지 한 번 쓸 수 있습니다. <b>남에게 주지 마세요.</b> 받은 사람이 내 질문을 모두 보고 크레딧도 쓸
            수 있습니다.
          </p>
        </div>
      ) : (
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(
              async () => {
                setCopied(false);
                setMade((await settings.createCode()) ?? "too_many");
              },
              () => setMade("failed"),
            )
          }
        >
          코드 만들기
        </button>
      )}
      {(made === "too_many" || made === "failed") && (
        <p className="error" role="alert">
          {made === "too_many"
            ? "코드를 너무 많이 만들었습니다. 한 시간쯤 뒤에 다시 해 주세요."
            : REDEEM.failed}
        </p>
      )}

      <form
        className="name-field"
        onSubmit={(e) => {
          e.preventDefault();
          setResult(null);
          setAsking("redeem");
        }}
      >
        <label htmlFor="code">다른 기기에서 만든 코드 넣기</label>
        <div className="pair">
          <input
            id="code"
            value={typed}
            placeholder="ABCD-2345"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={12}
            onChange={(e) => {
              setTyped(e.target.value);
              setResult(null);
            }}
          />
          <button className="btn" disabled={busy || cleanCode(typed).length !== CODE_LENGTH}>
            이어 쓰기
          </button>
        </div>
        {result && (
          <p className={result === "ok" ? "notice" : "error"} role={result === "ok" ? "status" : "alert"}>
            {REDEEM[result]}
          </p>
        )}
      </form>

      {devices > 1 && (
        <div className="devices">
          <p>
            지금 브라우저 {devices}곳에서 쓰고 있습니다.
            {laterDevices < devices - 1 &&
              " 여기보다 먼저 쓰던 브라우저는 여기서 끊을 수 없습니다. 남이 준 코드를 넣었다면 이 브라우저만 나가세요."}
          </p>
          {laterDevices > 0 && (
            <button
              className="link"
              disabled={busy}
              onClick={() =>
                void run(async () => void (await settings.disconnectLater()), () => setResult("failed"))
              }
            >
              여기보다 나중에 이은 {laterDevices}곳 끊기
            </button>
          )}
          <button className="link" disabled={busy} onClick={() => setAsking("leave")}>
            이 브라우저만 나가기
          </button>
        </div>
      )}

      {asking === "leave" && (
        <Modal title="이 브라우저만 나갈까요?" onClose={() => setAsking(null)}>
          <p>
            이 브라우저는 처음 온 사람처럼 새로 시작합니다. 지금 보이는 질문과 크레딧, 모델은 다른 브라우저에만
            남습니다.
          </p>
          <p>
            남이 준 코드를 넣었다면 나가세요. 나간 뒤에 하는 질문은 그 사람에게 보이지 않습니다. 이미 한 질문은
            그대로 보입니다.
          </p>
          <button
            className="btn primary"
            disabled={busy}
            onClick={() =>
              void run(
                async () => {
                  await settings.leave();
                  setAsking(null);
                  setResult(null);
                },
                () => {
                  setResult("failed");
                  setAsking(null);
                },
              )
            }
          >
            나가기
          </button>
          <button className="btn quiet" onClick={() => setAsking(null)}>
            취소
          </button>
        </Modal>
      )}

      {asking === "redeem" && (
        <Modal title="직접 만든 코드인가요?" onClose={() => setAsking(null)}>
          <p>
            <b>남이 준 코드를 넣으면 그 사람이 앞으로 내가 하는 질문을 모두 봅니다.</b> 크레딧을 주는 코드는
            없습니다. 내 다른 기기에서 만든 코드만 넣으세요.
          </p>
          <p>
            다른 기기의 기록으로 바뀝니다. 지금 이 기기에 있는 질문과 크레딧 {credits}개는 다시 볼 수 없고,
            합쳐지지도 않습니다.
          </p>
          <button
            className="btn primary"
            disabled={busy}
            onClick={() =>
              void run(
                async () => {
                  const next = await settings.redeemCode(typed);
                  setResult(next);
                  if (next === "ok") {
                    setTyped("");
                    setMade(null);
                  }
                  setAsking(null);
                },
                () => {
                  setResult("failed");
                  setAsking(null);
                },
              )
            }
          >
            내가 만든 코드로 이어 쓰기
          </button>
          <button className="btn quiet" onClick={() => setAsking(null)}>
            취소
          </button>
        </Modal>
      )}
    </section>
  );
}

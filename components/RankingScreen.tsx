"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { api } from "@/convex/_generated/api";
import { useSession } from "@/lib/session";
import { weekOf } from "@/lib/week";
import { BoxMascot } from "./BoxMascot";
import { ModelCard } from "./ModelCard";
import { TopBar } from "./TopBar";

const still = () => () => {};

export function RankingScreen() {
  const [ago, setAgo] = useState<0 | 1>(0);
  const session = useSession();
  // 빌드할 때는 지금이 몇째 주인지 정하지 않는다.
  const now = useSyncExternalStore(still, () => weekOf(Date.now()), () => null);
  const week = now === null ? null : now - ago;
  const rows = useQuery(api.ranking.top, week === null ? "skip" : { week });
  const mine = useQuery(api.ranking.mine, session && week !== null ? { session, week } : "skip");

  return (
    <div className="screen">
      <TopBar title="웃긴 AI 랭킹" />
      <main className="desk">
        <div className="ranking">
          <div className="modes" role="group" aria-label="기간">
            {([0, 1] as const).map((n) => (
              <button key={n} className="chip" aria-pressed={ago === n} onClick={() => setAgo(n)}>
                {n === 0 ? "이번 주" : "지난주"}
              </button>
            ))}
          </div>
          <p className="small">
            &lsquo;웃겼슴다&rsquo;를 눌러 준 사람 수로 매깁니다. 한 사람이 여러 번 눌러도 1점입니다. 월요일
            0시에 새로 시작합니다.
          </p>
          {rows && rows.length === 0 && (
            <div className="lobby">
              <BoxMascot size={132} />
              <h2>{ago === 0 ? "아직 아무도 못 웃겼슴다" : "지난주는 조용했슴다"}</h2>
              {ago === 0 && (
                <Link className="btn primary" href="/work">
                  첫 번째로 웃기러 가기
                </Link>
              )}
            </div>
          )}
          {rows && rows.length > 0 && (
            <ol className="ranks">
              {rows.map((row) => (
                <li key={row.id} className={row.id === mine?.id ? "mine" : undefined}>
                  {/* 점수가 같으면 등수도 같다. */}
                  <b className="rank">
                    {rows.findIndex((r) => r.laughs === row.laughs) + 1}
                    <span className="hidden">등</span>
                  </b>
                  <ModelCard model={row.model} />
                  <p className="laughs">
                    <b>{row.laughs.toLocaleString("ko-KR")}</b>명
                    {row.id === mine?.id && <span className="me">나</span>}
                  </p>
                </li>
              ))}
            </ol>
          )}
          {mine && !rows?.some((r) => r.id === mine.id) && (
            <p className="notice">
              내 모델은 {mine.laughs.toLocaleString("ko-KR")}명을 웃겼슴다.{" "}
              {!mine.listed &&
                "이름이 없거나 이번 주에 답변이 막힌 적이 있으면 랭킹에 오르지 않습니다."}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

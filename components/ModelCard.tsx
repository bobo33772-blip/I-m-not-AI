import { MAX_STARS, NAMELESS, type Model } from "@/lib/model";

/** 모델 이름과 강점 3개. 질문자에게 보이는 모습 그대로다. */
export function ModelCard({ model }: { model: Model }) {
  return (
    <div className="model">
      <b className="model-name">{model.name ?? NAMELESS}</b>
      {/* 답한 사람이 기록을 지우면 강점이 없다. */}
      {model.strengths.length > 0 && (
        <ul className="strengths">
          {model.strengths.map((s) => (
            <li key={s.name}>
              {s.name} <Stars count={s.stars} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Stars({ count }: { count: number }) {
  return (
    <span className="stars" role="img" aria-label={`별 ${MAX_STARS}개 중 ${count}개`}>
      {"★".repeat(count)}
      <i>{"★".repeat(MAX_STARS - count)}</i>
    </span>
  );
}

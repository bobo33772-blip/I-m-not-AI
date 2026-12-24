"use client";

import { useState } from "react";
import {
  MAX_MODEL_NAME,
  MAX_STARS,
  NAMELESS,
  STRENGTH_COUNT,
  STRENGTHS,
  TOTAL_STARS,
  type Model,
  type ModelRejection,
  type Strength,
  type StrengthName,
} from "@/lib/model";
import { visible } from "@/lib/safety";
import { Stars } from "./ModelCard";

const ERRORS: Record<ModelRejection | "failed", string> = {
  name_too_long: `이름은 ${MAX_MODEL_NAME}자까지 쓸 수 있습니다.`,
  name_banned: "쓸 수 없는 이름입니다. 욕설, 연락처, 링크는 넣을 수 없습니다.",
  name_taken: "실제 AI나 운영자, 기관의 이름은 쓸 수 없습니다. 하나뿐인 이름을 지어 주세요.",
  strengths: `강점 ${STRENGTH_COUNT}개에 별 ${TOTAL_STARS}개를 모두 나눠 주세요.`,
  failed: "저장하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.",
};

export function ModelForm({
  initial,
  onSave,
  onCancel,
}: {
  initial: Model | null;
  onSave: (model: Model) => Promise<ModelRejection | null>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [picked, setPicked] = useState<Strength[]>(initial?.strengths ?? []);
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const [saving, setSaving] = useState(false);

  const full = picked.length === STRENGTH_COUNT;
  const left = TOTAL_STARS - picked.reduce((sum, s) => sum + s.stars, 0);

  function toggle(strength: StrengthName) {
    setPicked((now) =>
      now.some((s) => s.name === strength)
        ? now.filter((s) => s.name !== strength)
        : // 하나를 바꿔 고르면 남은 별을 새 강점에 준다.
          [
            ...now,
            {
              name: strength,
              stars:
                now.length === STRENGTH_COUNT - 1
                  ? Math.min(MAX_STARS, TOTAL_STARS - now.reduce((sum, s) => sum + s.stars, 0))
                  : TOTAL_STARS / STRENGTH_COUNT,
            },
          ],
    );
  }

  function change(strength: StrengthName, by: 1 | -1) {
    setPicked((now) =>
      now.map((s) => (s.name === strength ? { ...s, stars: s.stars + by } : s)),
    );
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      setError(await onSave({ name: visible(name) || null, strengths: picked }));
    } catch {
      setError("failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="model-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h1>{initial ? "모델 고치기" : "어떤 AI임까?"}</h1>

      <label className="name-field">
        모델 이름 (선택)
        <input
          value={name}
          maxLength={MAX_MODEL_NAME}
          placeholder={NAMELESS}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
        <span className="small">
          {name.length}/{MAX_MODEL_NAME}자. 이름은 랭킹에 공개됩니다. 비우면 &lsquo;{NAMELESS}&rsquo;로
          보이고 랭킹에 오르지 않습니다.
        </span>
      </label>

      <fieldset>
        <legend>
          강점 {STRENGTH_COUNT}개 고르기 ({picked.length}/{STRENGTH_COUNT})
        </legend>
        <div className="chips">
          {STRENGTHS.map((s) => {
            const on = picked.some((p) => p.name === s);
            return (
              <button
                key={s}
                type="button"
                className="chip"
                aria-pressed={on}
                disabled={full && !on}
                onClick={() => toggle(s)}
              >
                {s}
              </button>
            );
          })}
        </div>
      </fieldset>

      {full && (
        <fieldset>
          <legend>
            별 {TOTAL_STARS}개 나눠 주기 (남은 별 {left}개)
          </legend>
          {picked.map((s) => (
            <div key={s.name} className="star-row">
              <span>{s.name}</span>
              <button
                type="button"
                aria-label={`${s.name} 별 하나 빼기`}
                disabled={s.stars <= 1}
                onClick={() => change(s.name, -1)}
              >
                −
              </button>
              <Stars count={s.stars} />
              <button
                type="button"
                aria-label={`${s.name} 별 하나 더하기`}
                disabled={s.stars >= MAX_STARS || left <= 0}
                onClick={() => change(s.name, 1)}
              >
                +
              </button>
            </div>
          ))}
          <p className="small">한 강점을 올리려면 다른 강점에서 별을 빼세요.</p>
        </fieldset>
      )}

      {error && (
        <p className="error" role="alert">
          {ERRORS[error]}
        </p>
      )}
      <button className="btn primary" disabled={!full || left !== 0 || saving}>
        {initial ? "저장" : "이 모델로 정하기"}
      </button>
      {onCancel && (
        <button type="button" className="btn quiet" onClick={onCancel}>
          취소
        </button>
      )}
    </form>
  );
}

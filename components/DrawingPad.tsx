"use client";

import { useEffect, useRef, useState } from "react";
import {
  COLORS,
  countPoints,
  ERASER,
  HEIGHT,
  MAX_POINTS,
  MAX_STROKES,
  pack,
  paint,
  SIZES,
  WIDTH,
  type Stroke,
} from "@/lib/drawing";

/** 이보다 가까운 점은 버린다. 눈에 띄지 않고 저장 용량이 준다. */
const MIN_STEP = 4;

export function DrawingPad({
  strokes,
  onChange,
  disabled,
}: {
  strokes: Stroke[];
  onChange: (strokes: Stroke[]) => void;
  disabled: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef<{ pointer: number; points: number[] } | null>(null);
  const [color, setColor] = useState(1);
  const [size, setSize] = useState(1);

  const room = MAX_POINTS - countPoints(strokes);
  const full = room <= 0 || strokes.length >= MAX_STROKES;

  useEffect(() => {
    paint(canvas.current!.getContext("2d")!, strokes);
  }, [strokes]);

  function add(e: { clientX: number; clientY: number }) {
    const { points } = current.current!;
    if (points.length / 2 >= room) return;
    const box = canvas.current!.getBoundingClientRect();
    const clamp = (n: number, max: number) => Math.round(Math.min(max, Math.max(0, n)));
    const x = clamp(((e.clientX - box.left) / box.width) * WIDTH, WIDTH);
    const y = clamp(((e.clientY - box.top) / box.height) * HEIGHT, HEIGHT);
    const [lastX, lastY] = points.slice(-2);
    if (points.length && Math.hypot(x - lastX, y - lastY) < MIN_STEP) return;
    points.push(x, y);
  }

  const withCurrent = () => [...strokes, { color, size, points: pack(current.current!.points) }];

  function finish(e: React.PointerEvent) {
    if (current.current?.pointer !== e.pointerId) return;
    const next = withCurrent();
    current.current = null;
    onChange(next);
  }

  return (
    <div className="pad">
      <canvas
        ref={canvas}
        width={WIDTH}
        height={HEIGHT}
        role="img"
        aria-label="그림판. 손가락이나 마우스로 그립니다."
        onPointerDown={(e) => {
          // 두 번째 손가락과 마우스 오른쪽 버튼은 무시한다.
          if (disabled || full || current.current || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          current.current = { pointer: e.pointerId, points: [] };
          add(e);
          paint(e.currentTarget.getContext("2d")!, withCurrent());
        }}
        onPointerMove={(e) => {
          if (current.current?.pointer !== e.pointerId) return;
          // 빠르게 그으면 여러 점이 한 번에 묶여 온다.
          const moves = e.nativeEvent.getCoalescedEvents?.() ?? [];
          for (const move of moves.length ? moves : [e]) add(move);
          paint(e.currentTarget.getContext("2d")!, withCurrent());
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
      />
      <div className="swatches" role="group" aria-label="색상">
        {COLORS.map(
          (c, i) =>
            i !== ERASER && (
              <button
                key={c.name}
                type="button"
                aria-label={c.name}
                aria-pressed={color === i}
                style={{ background: c.hex }}
                onClick={() => setColor(i)}
              />
            ),
        )}
      </div>
      <div className="tools">
        <div role="group" aria-label="굵기">
          {SIZES.map((s, i) => (
            <button
              key={s.name}
              type="button"
              className="chip"
              aria-label={s.name}
              aria-pressed={size === i}
              onClick={() => setSize(i)}
            >
              <i style={{ width: 4 + i * 6, height: 4 + i * 6 }} />
            </button>
          ))}
        </div>
        <button
          type="button"
          className="chip"
          aria-pressed={color === ERASER}
          onClick={() => setColor(color === ERASER ? 1 : ERASER)}
        >
          지우개
        </button>
        <button
          type="button"
          className="chip"
          disabled={disabled || strokes.length === 0}
          onClick={() => onChange([])}
        >
          전체 지우기
        </button>
      </div>
      {full && (
        <p className="small" role="status">
          더 그릴 수 없습니다. 이대로 보내거나 전체 지우기를 눌러 주세요.
        </p>
      )}
    </div>
  );
}

"use client";

import { useQuery } from "convex/react";
import { useEffect, useRef } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { HEIGHT, paint, WIDTH } from "@/lib/drawing";
import { useSession } from "@/lib/session";

/** 질문자가 받은 그림. */
export function DrawingView({ questionId, by }: { questionId: Id<"questions">; by: string }) {
  const session = useSession();
  const strokes = useQuery(api.chat.drawing, session ? { session, questionId } : "skip");
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (strokes) paint(canvas.current!.getContext("2d")!, strokes);
  }, [strokes]);

  return (
    <canvas
      ref={canvas}
      className="drawing"
      width={WIDTH}
      height={HEIGHT}
      role="img"
      aria-label={strokes ? `${by}의 그림 답변` : "그림을 불러오는 중"}
      aria-busy={!strokes}
    />
  );
}

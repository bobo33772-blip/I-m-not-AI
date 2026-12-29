import type { MutationCtx, QueryCtx } from "../_generated/server";

/** 그림 답변을 받는지. 그림에는 필터가 없어서, 나쁜 그림이 돌면 운영자가 끈다(admin.setDrawing). */
export async function drawingOn(ctx: QueryCtx | MutationCtx): Promise<boolean> {
  return (await ctx.db.query("switches").first())?.drawing ?? true;
}

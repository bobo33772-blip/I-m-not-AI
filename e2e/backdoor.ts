import { v } from "convex/values";
import type { TableNames } from "../convex/_generated/dataModel";
import { internal } from "../convex/_generated/api";
import { mutation } from "../convex/_generated/server";
import schema from "../convex/schema";

/**
 * 화면 검사에서만 쓰는 함수. serve.mjs가 복사본의 convex/e2e.ts로 넣는다.
 * convex/에 두면 실제 서버에도 올라가서 누구나 데이터를 지울 수 있게 된다. 옮기지 않는다.
 */

/** 모든 데이터를 지운다. 네트워크 열쇠도 새로 만들어져서 네트워크별 속도 제한도 처음부터 센다. */
export const reset = mutation({
  args: {},
  handler: async (ctx) => {
    for (const job of await ctx.db.system.query("_scheduled_functions").collect()) {
      if (job.state.kind === "pending") await ctx.scheduler.cancel(job._id);
    }
    for (const table of Object.keys(schema.tables) as TableNames[]) {
      for (const { _id } of await ctx.db.query(table).collect()) await ctx.db.delete(_id);
    }
  },
});

/** 운영자처럼 그림 답변을 끄고 켠다. */
export const setDrawing = mutation({
  args: { on: v.boolean() },
  handler: async (ctx, { on }) => {
    await ctx.runMutation(internal.admin.setDrawing, { on });
  },
});

/** 쉬는 사람이 ms 뒤에 쉬기를 마치게 한다. 10분을 기다리지 않는다. */
export const endRest = mutation({
  args: { ms: v.number() },
  handler: async (ctx, { ms }) => {
    for (const { _id, restUntil } of await ctx.db.query("members").collect()) {
      if (restUntil) await ctx.db.patch("members", _id, { restUntil: Date.now() + ms });
    }
  },
});

/** 답변자를 기다리는 질문을 모두 만료시킨다. 10분을 기다리지 않는다. */
export const expireAll = mutation({
  args: {},
  handler: async (ctx) => {
    const waiting = await ctx.db
      .query("questions")
      .withIndex("by_status", (q) => q.eq("status", "waiting"))
      .collect();
    for (const { _id } of waiting) await ctx.runMutation(internal.chat.expire, { questionId: _id });
  },
});

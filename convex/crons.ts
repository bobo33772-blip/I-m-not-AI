import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// 한국 시각 새벽 4시 17분
crons.daily(
  "purge old questions",
  { hourUTC: 19, minuteUTC: 17 },
  internal.maintenance.purgeOldQuestions,
  {},
);

crons.daily(
  "purge old scores",
  { hourUTC: 19, minuteUTC: 27 },
  internal.maintenance.purgeOldScores,
  {},
);

export default crons;

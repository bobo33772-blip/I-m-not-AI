import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// 한국 시각 새벽 4시 17분부터 10분 간격
crons.daily(
  "purge old questions",
  { hourUTC: 19, minuteUTC: 17 },
  internal.maintenance.purgeOldQuestions,
  {},
);

crons.daily(
  "purge old records",
  { hourUTC: 19, minuteUTC: 27 },
  internal.maintenance.purgeOldRecords,
  {},
);

crons.daily(
  "purge idle members",
  { hourUTC: 19, minuteUTC: 37 },
  internal.maintenance.purgeIdleMembers,
  {},
);

crons.daily(
  "purge rate limits",
  { hourUTC: 19, minuteUTC: 47 },
  internal.maintenance.purgeRateLimits,
  {},
);

export default crons;

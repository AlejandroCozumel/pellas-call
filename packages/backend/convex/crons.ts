import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "daily outreach automation tick",
  { minutes: 15 },
  internal.system.outreach.runDailyAutomationTick,
);

crons.interval(
  "outreach pending call dispatcher",
  { minutes: 5 },
  internal.system.outreach.runPendingDispatchTick,
);

export default crons;

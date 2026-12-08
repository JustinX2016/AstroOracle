import { handleSchedule } from "@vercel/schedules";
import { runOnyxHeartbeatPush } from "./_lib/relayer.js";

export const maxDuration = 60;

export const POST = handleSchedule(async (metadata) => {
  console.log(
    `[relayer] schedule=${metadata.name} execution=${metadata.executionId} scheduledAt=${metadata.scheduledAt.toISOString()}`
  );
  const result = await runOnyxHeartbeatPush();
  console.log("[relayer] result:", JSON.stringify(result));
});

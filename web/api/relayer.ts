import { handleSchedule } from "@vercel/schedules";
// Pre-bundled ESM build of ./_lib/relayer.ts (see scripts/build-relayer.mjs).
// Avoids Vercel's ERR_REQUIRE_ESM when @cosmjs/crypto (CJS) requires @noble/hashes v2 (ESM-only).
import { runOnyxHeartbeatPush } from "./_lib/relayer.bundle.mjs";

export const maxDuration = 60;

export const POST = handleSchedule(async (metadata) => {
  console.log(
    `[relayer] schedule=${metadata.name} execution=${metadata.executionId} scheduledAt=${metadata.scheduledAt.toISOString()}`
  );
  const result = await runOnyxHeartbeatPush({
    executionId: metadata.executionId,
    scheduledAt: metadata.scheduledAt,
  });
  console.log("[relayer] result:", JSON.stringify(result));
});

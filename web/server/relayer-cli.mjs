import { runOnyxHeartbeatPush } from "../api/_lib/relayer.ts";

function parseUgnot(rawCoins) {
  const cleaned = rawCoins.trim().replace(/^"|"$/g, "");
  for (const part of cleaned.split(",")) {
    const item = part.trim();
    if (item.endsWith("ugnot")) {
      const val = Number.parseInt(item.slice(0, item.length - 5), 10);
      if (Number.isFinite(val)) return val;
    }
  }
  return 0;
}

async function queryBalanceUgnot(rpcUrl, address) {
  const resp = await fetch(rpcUrl.replace(/\/+$/, ""), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "abci_query",
      params: { path: `bank/balances/${address}`, data: "" },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) throw new Error(`RPC HTTP ${resp.status}`);
  const j = await resp.json();
  const data = j?.result?.response?.ResponseBase?.Data ?? j?.result?.response?.Data ?? "";
  if (!data) return 0;
  return parseUgnot(Buffer.from(data, "base64").toString("utf8"));
}

async function sendWebhook(severity, title, detail) {
  const webhookUrl = (process.env.ASTRO_ALERT_WEBHOOK_URL || "").trim();
  if (!webhookUrl) return;
  try {
    const content = `[AstroOracle][${severity.toUpperCase()}] ${title} — ${detail}`;
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "astrooracle-relayer",
        severity,
        title,
        detail,
        timestamp: new Date().toISOString(),
        content,
        text: content,
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Do not fail relayer execution on webhook timeout
  }
}

async function main() {
  const execId = `vps-${Date.now()}`;
  const rpcUrl = (process.env.ASTRO_GNO_RPC || "https://rpc.onyx.testnets.gno.land:443").trim();
  const relayerAddr = (process.env.ASTRO_RELAYER_ADDRESS || "").trim();
  const minBal = Number.parseInt((process.env.ASTRO_MIN_BALANCE_UGNOT || "5000000").trim(), 10) || 5_000_000;
  const parsedTimeout = Number.parseInt((process.env.ASTRO_RELAYER_TIMEOUT_MS || "75000").trim(), 10);
  const watchdogMs = Number.isFinite(parsedTimeout) && parsedTimeout >= 10_000 ? parsedTimeout : 75_000;

  let exitCode = 0;
  const watchdog = setTimeout(() => {
    void (async () => {
      console.error(
        JSON.stringify({
          executionId: execId,
          address: relayerAddr || undefined,
          status: "error",
          error: "relayer execution watchdog timeout",
        })
      );
      await sendWebhook(
        "error",
        "VPS Relayer Watchdog Timeout",
        `executionId=${execId} exceeded ${watchdogMs}ms deadline`
      );
      process.exit(1);
    })();
  }, watchdogMs);
  watchdog.unref?.();

  let balanceUgnot = null;
  try {
    if (/^g1[a-z0-9]{20,60}$/.test(relayerAddr)) {
      try {
        balanceUgnot = await queryBalanceUgnot(rpcUrl, relayerAddr);
        if (balanceUgnot < minBal) {
          await sendWebhook(
            "warning",
            "VPS Relayer GNOT balance low",
            `address=${relayerAddr} balance=${balanceUgnot}ugnot (< ${minBal}ugnot)`
          );
        }
      } catch {
        // Non-fatal balance check error
      }
    }

    try {
      const result = await runOnyxHeartbeatPush({ executionId: execId });
      console.log(
        JSON.stringify({
          executionId: execId,
          address: relayerAddr || undefined,
          balance_ugnot: balanceUgnot,
          ...result,
        })
      );
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      await sendWebhook("error", "VPS Relayer Heartbeat Failed", errMsg);
      console.error(
        JSON.stringify({
          executionId: execId,
          address: relayerAddr || undefined,
          balance_ugnot: balanceUgnot,
          status: "error",
          error: errMsg,
        })
      );
      exitCode = 1;
      process.exitCode = 1;
    }
  } finally {
    clearTimeout(watchdog);
    process.exit(exitCode);
  }
}

await main();

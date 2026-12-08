import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { AstroOracleClient } from "../client.js";
import type { AdenaProvider, PriceBundle } from "../types.js";

function sampleBundle(override: Partial<PriceBundle> = {}): PriceBundle {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    feed_id: "GNOT/USD",
    decimals: 8,
    median_price: 3782500,
    median_timestamp: nowSec - 2,
    signer_count: 3,
    threshold: 3,
    quorum_met: true,
    observations: [
      {
        price: 3782500,
        timestamp: nowSec - 2,
        pub_key_hex: "aa".repeat(32),
        signature_hex: "bb".repeat(64),
      },
    ],
    packed_observations: `3782500,${nowSec - 2},${"aa".repeat(32)},${"bb".repeat(64)}`,
    ...override,
  };
}

test("AstroOracleClient fetches fresh bundles, queries Onyx ABCI, and builds Adena/CLI calls", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const gnotBundle = sampleBundle({ feed_id: "GNOT/USD", median_timestamp: nowSec - 2 });
  const staleBundle = sampleBundle({
    feed_id: "STALE/USD",
    median_timestamp: nowSec - 500,
  });
  const noQuorumBundle = sampleBundle({
    feed_id: "NOQUORUM/USD",
    signer_count: 1,
    quorum_met: false,
  });

  const srv = http.createServer((req, res) => {
    if (req.url === "/v1/prices/GNOT%2FUSD") {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(gnotBundle));
      return;
    }
    if (req.url === "/v1/prices/STALE%2FUSD") {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(staleBundle));
      return;
    }
    if (req.url === "/v1/prices/NOQUORUM%2FUSD") {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(noQuorumBundle));
      return;
    }
    if (req.url === "/v1/prices") {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          chain_id: "onyx-1",
          realm_path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle",
          feeds: [gnotBundle, staleBundle, noQuorumBundle],
        })
      );
      return;
    }
    if (req.url === "/v1/ticks/BTC%2FUSD") {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          feed_id: "BTC/USD",
          decimals: 8,
          mark_price: 4691820000000,
          bid_price: 4690881636000,
          ask_price: 4692758364000,
          timestamp: nowSec,
          emitted_at_ms: nowSec * 1000,
          stream_seq: 42,
          threshold: 3,
          signer_count: 3,
          quorum_met: true,
          observations: gnotBundle.observations,
          packed_observations: gnotBundle.packed_observations,
        })
      );
      return;
    }
    if (req.url === "/v1/reserves/stGNOT%2FGNOT") {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          reserve_id: "stGNOT/GNOT",
          asset_symbol: "stGNOT",
          custodian: "AstroStake Validator Escrow",
          asset_type: "LST",
          decimals: 6,
          reserves_scaled: 12485000000000,
          liabilities_scaled: 12260000000000,
          nav_scaled: 101835236,
          backing_ratio_bps: 10183,
          timestamp: nowSec,
          threshold: 3,
          signer_count: 3,
          quorum_met: true,
          attestations: [],
          packed_attestations: "12485000000000|12260000000000|101835236|1700000000|aa|bb",
        })
      );
      return;
    }
    if (req.method === "POST" && req.url === "/") {
      const stateJson = JSON.stringify({
        chain_id: "onyx-1",
        block_height: 1701188,
        block_time: nowSec,
        global_paused: false,
        admin: "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x",
        guardian: "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x",
        threshold: 3,
        signer_count: 3,
        signers: [],
        feeds: [],
      });
      const gnoResult = `("${stateJson.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}" string)`;
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: {
            response: {
              ResponseBase: {
                Data: Buffer.from(gnoResult, "utf8").toString("base64"),
              },
            },
          },
        })
      );
      return;
    }
    res.statusCode = 404;
    res.end("not found");
  });

  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  const addr = srv.address();
  assert(addr && typeof addr !== "string");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const client = AstroOracleClient.forOnyx({
      rpcUrl: baseUrl,
      aggregatorUrl: baseUrl,
      boltUrl: baseUrl,
      porUrl: baseUrl,
    });

    const porProof = await client.fetchReserveProof("stGNOT/GNOT");
    assert.equal(porProof.reserve_id, "stGNOT/GNOT");
    assert.equal(porProof.backing_ratio_bps, 10183);

    const porMsg = client.buildPoRUpdateMessage({
      caller: "g1user",
      reserveID: porProof.reserve_id,
      packedAttestations: porProof.packed_attestations,
    });
    assert.equal(porMsg.value.func, "UpdateReservePacked");

    const applyMsg = client.buildSignerApplyMessage({
      caller: "g1user",
      pubKeyHex: "aa".repeat(32),
      moniker: "node-1",
      organization: "AstroLab",
      region: "ap-southeast-1",
      contact: "@justinx",
      infraSpec: "4vCPU/8GB",
    });
    assert.equal(applyMsg.value.func, "ApplyAsSigner");

    const boltTick = await client.fetchBoltTick("BTC/USD");
    assert.equal(boltTick.feed_id, "BTC/USD");
    assert.equal(boltTick.stream_seq, 42);
    assert(boltTick.bid_price < boltTick.mark_price && boltTick.ask_price > boltTick.mark_price);

    const commitMsg = client.buildBoltCommitMessage({
      caller: "g1user",
      feedID: "BTC/USD",
      side: "LONG",
      sizeUSD: "100000000000",
      leverageBps: 100000,
      refPrice: boltTick.mark_price,
      maxSlippageBps: 500,
    });
    assert.equal(commitMsg.value.func, "CommitPerpOrder");

    const settleMsg = client.buildBoltSettleMessage({
      caller: "g1user",
      orderID: 1,
      streamSeq: boltTick.stream_seq,
      packedObservations: boltTick.packed_observations,
    });
    assert.equal(settleMsg.value.func, "SettlePerpOrderWithBolt");

    const bundle = await client.fetchPullBundle("GNOT/USD", { maxAgeSec: 60 });
    assert.equal(bundle.feed_id, "GNOT/USD");
    assert.equal(bundle.median_price, 3782500);

    await assert.rejects(
      () => client.fetchPullBundle("STALE/USD", { maxAgeSec: 60 }),
      /stale/i
    );
    await assert.rejects(
      () => client.fetchPullBundle("NOQUORUM/USD"),
      /quorum/i
    );

    const validBundles = await client.fetchAllPullBundles({ maxAgeSec: 60 });
    assert.equal(validBundles.length, 1);
    assert.equal(validBundles[0].feed_id, "GNOT/USD");

    const packedBatch = AstroOracleClient.packBatchPayload([gnotBundle]);
    assert(packedBatch.startsWith("GNOT/USD|3782500,"));

    const state = await client.getOnChainState();
    assert.equal(state.chain_id, "onyx-1");
    assert.equal(state.block_height, 1701188);
    assert.equal(state.threshold, 3);

    const mockAdena: AdenaProvider = {
      GetAccount: async () => ({ data: { address: "g1user" } }),
      DoContract: async (params) => {
        assert.equal(params.messages[0].value.func, "EvaluatePositionWithPull");
        assert.equal(params.gasWanted, 60_000_000);
        return { code: 0, status: "success", data: { hash: "TX_ONYX_1" } };
      },
    };
    const res = await client.executeWithPullViaAdena({
      caller: "g1user",
      pkgPath: client.config.vaultRealm!,
      func: "EvaluatePositionWithPull",
      args: ["GNOT/USD", "10000000000", "6", "18000000000", "300"],
      feedID: "GNOT/USD",
      adena: mockAdena,
    });
    assert.equal(res.txHash, "TX_ONYX_1");

    const cli = client.buildGnokeyCommand({
      func: "UpdatePricePacked",
      args: ["GNOT/USD", bundle.packed_observations],
    });
    assert(cli.includes("-gas-wanted 60000000"));
    assert(cli.includes('-chainid "onyx-1"'));
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

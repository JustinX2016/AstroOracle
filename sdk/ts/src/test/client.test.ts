import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import test from "node:test";
import {
  AstroOracleClient,
  ONYX_TESTNET_PRESET,
  computeAcceptablePriceBigInt,
  deviationBpsBigInt,
  encodeSigningPayload,
  formatFixedBigInt,
  mulDivBigInt,
  parseFixedBigInt,
  scaleFixedBigInt,
  verifyPriceBundle,
} from "../index.js";
import type { AdenaProvider, BoltTickFrame, PriceBundle, SignedObservation } from "../types.js";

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
    if (req.url === `/v1/ticks/at?feed=BTC%2FUSD&after_ts=${nowSec - 5}`) {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          feed_id: "BTC/USD",
          decimals: 8,
          mark_price: 4692000000000,
          bid_price: 4691061600000,
          ask_price: 4692938400000,
          timestamp: nowSec - 4,
          emitted_at_ms: (nowSec - 4) * 1000,
          stream_seq: 43,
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
      send: "500000ugnot",
    });
    assert(cli.includes("-gas-wanted 60000000"));
    assert(cli.includes('-chainid "onyx-1"'));
    assert(cli.includes('-send "500000ugnot"'));

    const tickAfter = await client.fetchBoltTickAfter("BTC/USD", nowSec - 5);
    assert.equal(tickAfter.timestamp, nowSec - 4);
    assert.equal(tickAfter.mark_price, 4692000000000);

    const callWithSend = client.buildCallMessage({
      caller: "g1user",
      pkgPath: client.config.boltRealm!,
      func: "CommitOrder",
      args: ["BTC/USD", "LONG"],
      send: "250000ugnot",
    });
    assert.equal(callWithSend.value.send, "250000ugnot");
    assert.throws(() =>
      client.buildCallMessage({
        caller: "g1user",
        pkgPath: client.config.boltRealm!,
        func: "CommitOrder",
        args: [],
        send: "100;rm -rf /",
      })
    );

    const commitV2Msg = client.buildBoltV2CommitMessage({
      caller: "g1user",
      feedID: "BTC/USD",
      side: "LONG",
      sizeUSD: 100000000000n,
      leverageBps: 50000,
      acceptablePrice: 5050000000000n,
      send: "100000ugnot",
    });
    assert.equal(commitV2Msg.value.func, "CommitOrder");
    assert.equal(commitV2Msg.value.args[4], "5050000000000");

    const settleV2Msg = client.buildBoltV2SettleMessage({
      caller: "g1user",
      orderID: 7,
      packedObservations: tickAfter.packed_observations,
    });
    assert.equal(settleV2Msg.value.func, "SettleOrder");
    assert.deepEqual(settleV2Msg.value.args, ["7", tickAfter.packed_observations]);

    const batchAdena: AdenaProvider = {
      SwitchNetwork: async () => ({ code: 0, status: "success" }),
      GetAccount: async () => ({ data: { address: "g1user" } }),
      DoContract: async (params) => {
        assert.equal(params.messages.length, 2);
        assert.equal(params.messages[0].value.send, "100000ugnot");
        return { code: 0, status: "success", data: { hash: "TX_BATCH_2" } };
      },
    };
    const batchHash = await client.executeMessagesViaAdena({
      messages: [commitV2Msg, settleV2Msg],
      adena: batchAdena,
    });
    assert.equal(batchHash, "TX_BATCH_2");

    const badNetAdena: AdenaProvider = {
      SwitchNetwork: async () => ({ code: 4001, status: "failure", message: "Wrong network" }),
      GetAccount: async () => ({ data: { address: "g1user" } }),
      DoContract: async () => ({ code: 0, status: "success", data: { hash: "NEVER" } }),
    };
    await assert.rejects(
      () => client.executeMessagesViaAdena({ messages: [commitV2Msg], adena: badNetAdena }),
      /Wrong network/
    );
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test("BigInt fixed-point math helpers preserve precision past Number.MAX_SAFE_INTEGER", () => {
  assert.equal(formatFixedBigInt(3782500n, 8), "0.03782500");
  assert.equal(formatFixedBigInt(-150000000n, 8), "-1.50000000");
  assert.equal(parseFixedBigInt("95123.45", 8), 9512345000000n);
  assert.throws(() => parseFixedBigInt("1.123456789", 8), RangeError);

  assert.equal(scaleFixedBigInt(123456789n, 8, 6), 1234567n);
  assert.equal(scaleFixedBigInt(1500000n, 6, 18), 1500000000000000000n);

  const big = 90071992547409931234567n;
  assert.equal(mulDivBigInt(big, 10000n, 10000n), big);
  assert.equal(deviationBpsBigInt(100_00000000n, 105_00000000n), 500n);
});

test("verifyPriceBundle validates Ed25519 signatures and rejects tampering", async () => {
  const chainId = "onyx-1";
  const realmPath = "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle";
  const nowSec = Math.floor(Date.now() / 1000);

  const signers = [0, 1, 2].map(() => crypto.generateKeyPairSync("ed25519"));
  const pubHexes = signers.map((kp) => {
    const spki = kp.publicKey.export({ format: "der", type: "spki" });
    return Buffer.from(spki).subarray(-32).toString("hex").toLowerCase();
  });

  const signObs = (idx: number, price: number, ts: number): SignedObservation => {
    const payload = encodeSigningPayload({
      chainId,
      realmPath,
      feedId: "BTC/USD",
      price,
      decimals: 8,
      timestamp: ts,
    });
    const digest = crypto.createHash("sha256").update(payload).digest();
    const sig = crypto.sign(null, digest, signers[idx].privateKey).toString("hex").toLowerCase();
    return {
      price,
      timestamp: ts,
      pub_key_hex: pubHexes[idx],
      signature_hex: sig,
    };
  };

  const validObs = [
    signObs(0, 95000_00000000, nowSec - 2),
    signObs(1, 95010_00000000, nowSec - 1),
    signObs(2, 95020_00000000, nowSec),
  ];

  const validBundle: PriceBundle = {
    feed_id: "BTC/USD",
    decimals: 8,
    median_price: 95010_00000000,
    median_timestamp: nowSec - 1,
    signer_count: 3,
    threshold: 3,
    quorum_met: true,
    observations: validObs,
    packed_observations: "unused-here",
  };

  const verified = await verifyPriceBundle(validBundle, {
    chainId,
    realmPath,
    expectedFeedId: "BTC/USD",
    allowedSigners: pubHexes,
    nowUnixSec: nowSec,
  });
  assert.equal(verified.medianPrice, 95010_00000000n);
  assert.equal(verified.validSigners.length, 3);

  await assert.rejects(
    () =>
      verifyPriceBundle(validBundle, {
        chainId,
        realmPath,
        expectedFeedId: "ETH/USD",
        nowUnixSec: nowSec,
      }),
    /mismatch/i
  );

  const tampered: PriceBundle = {
    ...validBundle,
    observations: [{ ...validObs[0], price: validObs[0].price + 1 }, validObs[1], validObs[2]],
  };
  await assert.rejects(
    () => verifyPriceBundle(tampered, { chainId, realmPath, nowUnixSec: nowSec }),
    /signature/i
  );

  const dup: PriceBundle = {
    ...validBundle,
    observations: [validObs[0], validObs[0], validObs[2]],
  };
  await assert.rejects(
    () => verifyPriceBundle(dup, { chainId, realmPath, nowUnixSec: nowSec }),
    /duplicate/i
  );

  const belowQuorum: PriceBundle = {
    ...validBundle,
    observations: [validObs[0], validObs[1]],
  };
  await assert.rejects(
    () => verifyPriceBundle(belowQuorum, { chainId, realmPath, minSigners: 3, nowUnixSec: nowSec }),
    /quorum/i
  );

  await assert.rejects(
    () =>
      verifyPriceBundle(validBundle, {
        chainId,
        realmPath,
        allowedSigners: pubHexes.slice(0, 2),
        nowUnixSec: nowSec,
      }),
    /unauthorized/i
  );
});

test("ONYX_TESTNET_PRESET points at www.astroteam.site and v2 oracle/bolt/vault realms", () => {
  assert.equal(ONYX_TESTNET_PRESET.aggregatorUrl, "https://www.astroteam.site/api/pull");
  assert.equal(ONYX_TESTNET_PRESET.boltUrl, "https://www.astroteam.site/api/bolt");
  assert.equal(ONYX_TESTNET_PRESET.porUrl, "https://www.astroteam.site/api/por");
  assert(ONYX_TESTNET_PRESET.oracleRealm.endsWith("/oracle_v2"));
  assert(ONYX_TESTNET_PRESET.boltRealm?.endsWith("/bolt_v2"));
  assert(ONYX_TESTNET_PRESET.vaultRealm?.endsWith("/demo_vault_v2"));
});

test("SDK v2 features: Bolt state normalization, fresh Pull, 0-gas qeval parsers, retry/failover, builders, and WS stream", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const sample = sampleBundle({ feed_id: "GNOT/USD", median_timestamp: nowSec - 1 });

  let boltMode: "v2" | "v1" = "v2";
  let retryHits = 0;
  let notFoundHits = 0;
  const seenUrls: string[] = [];

  const encodeGnoAbci = (rawStr: string) => ({
    jsonrpc: "2.0",
    id: 1,
    result: {
      response: {
        ResponseBase: {
          Data: Buffer.from(rawStr, "utf8").toString("base64"),
        },
      },
    },
  });

  const srv = http.createServer(async (req, res) => {
    seenUrls.push(req.url ?? "");
    if (req.url === "/v1/prices/GNOT%2FUSD?fresh=1") {
      retryHits += 1;
      if (retryHits === 1) {
        res.statusCode = 503;
        res.end("upstream busy");
        return;
      }
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(sample));
      return;
    }
    if (req.url === "/v1/prices?fresh=1") {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ chain_id: "onyx-1", realm_path: ONYX_TESTNET_PRESET.oracleRealm, feeds: [sample] }));
      return;
    }
    if (req.url === "/v1/prices/MISSING") {
      notFoundHits += 1;
      res.statusCode = 404;
      res.end("missing");
      return;
    }
    if (req.method === "POST" && req.url === "/") {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.from(c));
      const rpc = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
        params?: { data?: string };
      };
      const qData = Buffer.from(rpc.params?.data ?? "", "base64").toString("utf8");
      res.setHeader("content-type", "application/json");

      if (qData.includes("ExportBoltJSON()")) {
        const payload =
          boltMode === "v2"
            ? {
                min_delay_blocks: 1,
                max_settle_window_sec: 180,
                max_tick_age_sec: 60,
                total_orders: 2,
                active_count: 1,
                settled_count: 1,
                cancelled_count: 0,
                active_orders: [{ order_id: 2, feed_id: "BTC/USD", status: "COMMITTED", acceptable_price: 50000_00000000 }],
                recent_orders: [{ order_id: 1, feed_id: "BTC/USD", status: "SETTLED", acceptable_price: 49500_00000000 }],
              }
            : {
                min_delay_blocks: 1,
                max_settle_window_sec: 180,
                max_tick_age_sec: 60,
                total_orders: 2,
                settled_count: 1,
                orders: [
                  { order_id: 1, feed_id: "BTC/USD", status: "SETTLED" },
                  { order_id: 2, feed_id: "ETH/USD", status: "COMMITTED" },
                ],
              };
        const gnoStr = `("${JSON.stringify(payload).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}" string)`;
        res.end(JSON.stringify(encodeGnoAbci(gnoStr)));
        return;
      }

      if (qData.includes('.VerifyPricePacked("BTC/USD",')) {
        res.end(
          JSON.stringify(
            encodeGnoAbci(
              `(struct{("BTC/USD" string),(4656082000000 uint64),(8 uint8),(${nowSec} int64),(1773098 int64),(0 uint64),(4 int)} gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/types_v2.PriceData)\n(undefined)`
            )
          )
        );
        return;
      }
      if (qData.includes('.VerifyPricePacked("ETH/USD",')) {
        res.end(
          JSON.stringify(
            encodeGnoAbci(
              `(struct{("" string),(0 uint64),(0 uint8),(0 int64),(0 int64),(0 uint64),(0 int)} gno.land/p/.../types_v2.PriceData)\n(&(struct{("astrooracle_v2: observation quorum not met" string)} errors.errorString) *errors.errorString)`
            )
          )
        );
        return;
      }
      if (qData.includes('.GetPriceNormalized("BTC/USD", 60, 6)')) {
        res.end(
          JSON.stringify(
            encodeGnoAbci(
              `(struct{("BTC/USD" string),(46560820000 uint64),(6 uint8),(${nowSec} int64),(1773100 int64),(1 uint64),(4 int)} gno.land/p/.../types_v2.PriceData)\n(undefined)`
            )
          )
        );
        return;
      }
      if (qData.includes('.GetPriceNormalized("BTC/USD", 1, 6)')) {
        res.end(
          JSON.stringify(
            encodeGnoAbci(
              `(struct{("" string),(0 uint64),(0 uint8),(0 int64),(0 int64),(0 uint64),(0 int)} gno.land/p/.../types_v2.PriceData)\n(&(struct{("astrooracle_v2: price exceeds max allowed age" string)} errors.errorString) *errors.errorString)`
            )
          )
        );
        return;
      }
      if (qData.includes('.GetTWAPStrict("BTC/USD", 300, 60, 2)')) {
        res.end(JSON.stringify(encodeGnoAbci("(4650000000000 uint64)\n(undefined)")));
        return;
      }
      if (qData.includes('.GetTWAPStrict("BTC/USD", 300, 60, 9)')) {
        res.end(
          JSON.stringify(
            encodeGnoAbci(
              `(0 uint64)\n(&(struct{("astrooracle_v2: insufficient samples in twap window" string)} errors.errorString) *errors.errorString)`
            )
          )
        );
        return;
      }
    }
    res.statusCode = 404;
    res.end("not found");
  });

  const badRpcSrv = http.createServer((_req, res) => {
    res.statusCode = 502;
    res.end("bad gateway");
  });

  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  await new Promise<void>((resolve) => badRpcSrv.listen(0, "127.0.0.1", () => resolve()));
  const addr = srv.address();
  const badAddr = badRpcSrv.address();
  assert(addr && typeof addr !== "string");
  assert(badAddr && typeof badAddr !== "string");

  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const badRpcUrl = `http://127.0.0.1:${badAddr.port}`;

  try {
    const client = AstroOracleClient.forOnyx({
      rpcUrl: badRpcUrl,
      rpcUrls: [baseUrl],
      aggregatorUrl: baseUrl,
      boltUrl: baseUrl,
      maxRetries: 1,
      retryDelayMs: 5,
    });

    // Fresh query + 503 retry recovery
    const freshBundle = await client.fetchPullBundle("GNOT/USD", { fresh: true, maxAgeSec: 60 });
    assert.equal(freshBundle.feed_id, "GNOT/USD");
    assert.equal(retryHits, 2);

    const freshAll = await client.fetchAllPullBundles({ fresh: true, maxAgeSec: 60 });
    assert.equal(freshAll.length, 1);
    assert(seenUrls.includes("/v1/prices?fresh=1"));

    // 404 should NOT be retried
    await assert.rejects(() => client.fetchPullBundle("MISSING"), /HTTP 404/);
    assert.equal(notFoundHits, 1);

    // rpcUrls failover + getBoltState v2 normalization
    boltMode = "v2";
    const boltV2 = await client.getBoltState();
    assert.equal(boltV2.active_count, 1);
    assert.equal(boltV2.orders.length, 2);
    assert.equal(boltV2.orders[0].order_id, 2);

    // getBoltState v1 fallback
    boltMode = "v1";
    const boltV1 = await client.getBoltState();
    assert.equal(boltV1.active_orders?.length, 1);
    assert.equal(boltV1.recent_orders?.length, 1);

    // 0-gas qeval helpers
    const packed = `4656082000000,${nowSec},${"aa".repeat(32)},${"bb".repeat(64)}`;
    const vOk = await client.verifyPricePackedOnChain("BTC/USD", packed);
    assert.equal(vOk.ok, true);
    assert.equal(vOk.priceBigInt, 4656082000000n);
    assert.equal(vOk.signerCount, 4);

    const vErr = await client.verifyPricePackedOnChain("ETH/USD", packed);
    assert.equal(vErr.ok, false);
    assert.match(vErr.error ?? "", /quorum/i);

    const vInj = await client.verifyPricePackedOnChain('BTC/USD");panic("x', packed);
    assert.equal(vInj.ok, false);
    assert.match(vInj.error ?? "", /Invalid feedID/i);

    const vBadObs = await client.verifyPricePackedOnChain("BTC/USD", '123,"inject');
    assert.equal(vBadObs.ok, false);

    const normOk = await client.getPriceNormalized("BTC/USD", 60, 6);
    assert.equal(normOk.ok, true);
    assert.equal(normOk.decimals, 6);
    assert.equal(normOk.priceBigInt, 46560820000n);

    const normStale = await client.getPriceNormalized("BTC/USD", 1, 6);
    assert.equal(normStale.ok, false);
    assert.match(normStale.error ?? "", /age/i);

    const twapOk = await client.getTWAPStrict("BTC/USD", 300, 60, 2);
    assert.equal(twapOk.ok, true);
    assert.equal(twapOk.priceBigInt, 4650000000000n);

    const twapLow = await client.getTWAPStrict("BTC/USD", 300, 60, 9);
    assert.equal(twapLow.ok, false);
    assert.match(twapLow.error ?? "", /insufficient/i);

    // computeAcceptablePriceBigInt
    assert.equal(computeAcceptablePriceBigInt(50000_00000000n, "LONG", 100), 50500_00000000n);
    assert.equal(computeAcceptablePriceBigInt(50000_00000000n, "SHORT", 100), 49500_00000000n);
    assert.throws(() => computeAcceptablePriceBigInt(50000n, "LONG", 10000), RangeError);
    assert.throws(() => computeAcceptablePriceBigInt(1n, "SHORT", 5000), RangeError);

    // v2 message builders
    const cancelMsg = client.buildBoltCancelMessage({ caller: "g1user", orderID: 42n });
    assert.equal(cancelMsg.value.func, "CancelExpiredOrder");
    assert.deepEqual(cancelMsg.value.args, ["42"]);

    const forceMsg = client.buildForceSyncMessage({
      caller: "g1admin",
      feedID: "BTC/USD",
      packedObservations: packed,
    });
    assert.equal(forceMsg.value.func, "ForceSyncPricePacked");

    const regMsg = client.buildRegisterFeedV2Message({
      caller: "g1admin",
      feedID: "SOL/USD",
      decimals: 8,
      heartbeatSec: 300,
      maxDeviationBps: 1000,
      maxDeviationCeilingBps: 3000,
      deviationStepBpsPerHr: 300,
      maxPublishAgeSec: 60,
      maxFutureSkewSec: 15,
      maxSpreadSec: 30,
      historyCap: 32,
    });
    assert.equal(regMsg.value.func, "RegisterFeed");
    assert.deepEqual(regMsg.value.args, [
      "SOL/USD",
      "8",
      "300",
      "1000",
      "3000",
      "300",
      "60",
      "15",
      "30",
      "32",
    ]);

    assert.throws(
      () =>
        client.buildRegisterFeedV2Message({
          caller: "g1admin",
          feedID: "SOL/USD",
          decimals: 8,
          heartbeatSec: 300,
          maxDeviationBps: 1000,
          maxDeviationCeilingBps: 5500,
          deviationStepBpsPerHr: 300,
          maxPublishAgeSec: 60,
          maxFutureSkewSec: 15,
          maxSpreadSec: 30,
          historyCap: 32,
        }),
      RangeError
    );

    const updMsg = client.buildUpdateFeedConfigV2Message({
      caller: "g1admin",
      feedID: "BTC/USD",
      heartbeatSec: 300,
      maxDeviationBps: 1000,
      maxDeviationCeilingBps: 3000,
      deviationStepBpsPerHr: 300,
      maxPublishAgeSec: 60,
      maxFutureSkewSec: 15,
      maxSpreadSec: 30,
    });
    assert.equal(updMsg.value.func, "UpdateFeedConfig");
    assert.deepEqual(updMsg.value.args, ["BTC/USD", "300", "1000", "3000", "300", "60", "15", "30"]);

    assert.throws(
      () =>
        client.buildUpdateFeedConfigV2Message({
          caller: "g1admin",
          feedID: "BTC/USD",
          heartbeatSec: 300,
          maxDeviationBps: 2000,
          maxDeviationCeilingBps: 1500,
          deviationStepBpsPerHr: 300,
          maxPublishAgeSec: 60,
          maxFutureSkewSec: 15,
          maxSpreadSec: 0,
        }),
      RangeError
    );

    // WebSocket { ticks: [...] } unwrap + reconnect + clean close
    const sockets: FakeSocket[] = [];
    class FakeSocket {
      onopen: (() => void) | null = null;
      onmessage: ((ev: { data: string }) => void) | null = null;
      onerror: ((ev: unknown) => void) | null = null;
      onclose: ((ev?: unknown) => void) | null = null;
      closed = false;
      constructor(public url: string) {
        sockets.push(this);
      }
      close() {
        this.closed = true;
      }
    }

    const origWs = (globalThis as { WebSocket?: unknown }).WebSocket;
    try {
      (globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket;
      const received: BoltTickFrame[] = [];
      let opens = 0;
      let closes = 0;
      const sub = client.subscribeBoltStream(
        ["BTC/USD", "ETH/USD"],
        (tick) => received.push(tick),
        {
          streamUrl: "wss://bolt.astroteam.site/v1/bolt/ws",
          initialReconnectDelayMs: 15,
          maxReconnectDelayMs: 50,
          onOpen: () => {
            opens += 1;
          },
          onClose: () => {
            closes += 1;
          },
        }
      );

      assert.equal(sockets.length, 1);
      sockets[0].onopen?.();
      sockets[0].onmessage?.({ data: JSON.stringify({ type: "ping" }) });
      sockets[0].onmessage?.({
        data: JSON.stringify({
          ticks: [
            { feed_id: "BTC/USD", decimals: 8, mark_price: 100, bid_price: 99, ask_price: 101, timestamp: nowSec, emitted_at_ms: 1, stream_seq: 1, threshold: 3, signer_count: 4, quorum_met: true, observations: [], packed_observations: "x" },
            { feed_id: "ETH/USD", decimals: 8, mark_price: 200, bid_price: 199, ask_price: 201, timestamp: nowSec, emitted_at_ms: 1, stream_seq: 2, threshold: 3, signer_count: 4, quorum_met: true, observations: [], packed_observations: "y" },
          ],
        }),
      });
      sockets[0].onmessage?.({
        data: JSON.stringify({ feed_id: "GNOT/USD", decimals: 8, mark_price: 300, bid_price: 299, ask_price: 301, timestamp: nowSec, emitted_at_ms: 2, stream_seq: 3, threshold: 3, signer_count: 4, quorum_met: true, observations: [], packed_observations: "z" }),
      });

      assert.equal(opens, 1);
      assert.equal(received.length, 3);
      assert.deepEqual(
        received.map((r) => r.feed_id),
        ["BTC/USD", "ETH/USD", "GNOT/USD"]
      );

      // Simulate unexpected socket drop -> triggers reconnect
      sockets[0].onclose?.({ code: 1006 });
      await new Promise((r) => setTimeout(r, 35));
      assert.equal(sockets.length, 2);
      sockets[1].onopen?.();
      assert.equal(opens, 2);

      sub.close();
      assert.equal(sockets[1].closed, true);
      assert.equal(closes, 2);
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(sockets.length, 2);
    } finally {
      (globalThis as { WebSocket?: unknown }).WebSocket = origWs;
    }
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
    await new Promise<void>((resolve) => badRpcSrv.close(() => resolve()));
  }
});

test("SDK v0.3.0 supports registry_v2, Astro VRF, and Astro Functions builders & API", async () => {
  assert.ok(ONYX_TESTNET_PRESET.registryRealm?.endsWith("/registry_v2"));
  assert.ok(ONYX_TESTNET_PRESET.vrfRealm?.endsWith("/vrf"));
  assert.ok(ONYX_TESTNET_PRESET.functionsRealm?.endsWith("/functions"));
  assert.equal(ONYX_TESTNET_PRESET.vrfUrl, "https://www.astroteam.site/api/vrf");
  assert.equal(ONYX_TESTNET_PRESET.functionsUrl, "https://www.astroteam.site/api/functions");

  const srv = http.createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.method === "POST" && req.url === "/vrf/v1/prove") {
      res.end(
        JSON.stringify({
          domain: "ASTRO_VRF_V1",
          scheme: "deterministic-ed25519-m-of-n",
          chain_id: "onyx-1",
          vrf_realm: ONYX_TESTNET_PRESET.vrfRealm,
          request_id: "5",
          seed: "lootbox-1",
          requester: "g1user",
          request_height: "1780500",
          num_words: 4,
          input_digest_hex: "aa",
          output_hex: "bb",
          words: ["1", "2", "3", "4"],
          threshold: 3,
          signer_count: 3,
          quorum_met: true,
          proofs: [],
          packed_proofs: "pk1,sig1;pk2,sig2;pk3,sig3",
        })
      );
      return;
    }
    if (req.method === "POST" && req.url === "/functions/v1/execute") {
      res.end(
        JSON.stringify({
          domain: "ASTRO_FUNC_V1",
          chain_id: "onyx-1",
          functions_realm: ONYX_TESTNET_PRESET.functionsRealm,
          request_id: "9",
          url: "https://www.astroteam.site/api/pull/health",
          json_path: "$.status",
          value_type: "STRING",
          http_status: 200,
          result_value: "ok",
          timestamp: 1796985000,
          digest_hex: "cc",
          latency_ms: 12,
          threshold: 3,
          signer_count: 3,
          quorum_met: true,
          attestations: [],
          packed_attestations: "1796985000,pk1,sig1",
        })
      );
      return;
    }
    res.statusCode = 404;
    res.end("{}");
  });

  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const addr = srv.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;

  try {
    const client = AstroOracleClient.forOnyx({
      vrfUrl: `http://127.0.0.1:${port}/vrf`,
      functionsUrl: `http://127.0.0.1:${port}/functions`,
    });

    const applyV2 = client.buildSignerApplyMessage({
      caller: "g1op",
      pubKeyHex: "11".repeat(32),
      moniker: "op-v2",
      organization: "AstroLab",
      region: "ap-southeast",
      contact: "gh",
      infraSpec: "4vcpu",
      endpointUrl: "https://op.example.com",
    });
    assert.equal(applyV2.value.args.length, 7);
    assert.equal(applyV2.value.args[6], "https://op.example.com");

    const applyV1 = client.buildSignerApplyMessage({
      caller: "g1op",
      pubKeyHex: "11".repeat(32),
      moniker: "op-v1",
      organization: "AstroLab",
      region: "ap-southeast",
      contact: "gh",
      infraSpec: "4vcpu",
      endpointUrl: "https://ignored.example.com",
      registryRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry",
    });
    assert.equal(applyV1.value.args.length, 6);

    const withdrawMsg = client.buildSignerWithdrawMessage({
      caller: "g1op",
      pubKeyHex: "11".repeat(32),
    });
    assert.equal(withdrawMsg.value.func, "WithdrawApplication");
    assert.deepEqual(withdrawMsg.value.args, ["11".repeat(32)]);

    assert.throws(
      () =>
        client.buildVrfRequestMessage({
          caller: "g1u",
          seed: "s",
          numWords: 9,
        }),
      RangeError
    );
    const vrfReqMsg = client.buildVrfRequestMessage({
      caller: "g1u",
      seed: "lootbox-1",
      numWords: 4,
      memo: "m1",
    });
    assert.equal(vrfReqMsg.value.func, "RequestRandomWords");
    assert.deepEqual(vrfReqMsg.value.args, ["lootbox-1", "4", "m1"]);

    const proved = await client.proveVrf({
      request_id: 5,
      seed: "lootbox-1",
      requester: "g1user",
      request_height: 1780500,
      num_words: 4,
    });
    const vrfFulfillMsg = client.buildVrfFulfillMessage({
      caller: "g1keeper",
      requestId: proved.request_id,
      packedProofs: proved.packed_proofs,
    });
    assert.equal(vrfFulfillMsg.value.func, "FulfillRandomWords");
    assert.deepEqual(vrfFulfillMsg.value.args, ["5", proved.packed_proofs]);

    assert.throws(
      () =>
        client.buildFunctionSendMessage({
          caller: "g1u",
          url: "https://www.astroteam.site/api/pull/health",
          jsonPath: "   ",
          valueType: "STRING",
        }),
      /non-empty/
    );
    const fnSendMsg = client.buildFunctionSendMessage({
      caller: "g1u",
      url: "https://www.astroteam.site/api/pull/health",
      jsonPath: "$.status",
      valueType: "STRING",
    });
    assert.equal(fnSendMsg.value.func, "SendRequest");
    assert.deepEqual(fnSendMsg.value.args, [
      "https://www.astroteam.site/api/pull/health",
      "$.status",
      "STRING",
      "",
    ]);

    const executed = await client.executeFunction({
      request_id: 9,
      url: "https://www.astroteam.site/api/pull/health",
      json_path: "$.status",
      value_type: "STRING",
    });
    const fnFulfillMsg = client.buildFunctionFulfillMessage({
      caller: "g1keeper",
      requestId: executed.request_id,
      httpStatus: executed.http_status,
      resultValue: executed.result_value,
      packedAttestations: executed.packed_attestations,
    });
    assert.equal(fnFulfillMsg.value.func, "FulfillRequest");
    assert.deepEqual(fnFulfillMsg.value.args, [
      "9",
      "200",
      "ok",
      executed.packed_attestations,
    ]);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});
